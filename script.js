const CONFIG = window.PORTAL_CONFIG || {};
const PAGE_SIZE = 24;
let allBooks = [];
let filteredBooks = [];
let currentPage = 1;
let coverCache = new Map();
let suggestionItems = [];
let activeSuggestion = -1;
const $ = id => document.getElementById(id);

const norm = value => String(value ?? "").toLowerCase().trim();
const clean = value => value == null ? "" : String(value).trim();
const esc = value => clean(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const validUrl = value => {
  try { const u = new URL(value); return ["http:","https:"].includes(u.protocol) ? u.href : ""; }
  catch { return ""; }
};
function identifier(value) {
  const raw=clean(value);
  if(!raw || /^(none|null|nan|n\/a|na|-)$/i.test(raw)) return "";
  const id=raw.replace(/[^0-9Xx]/g,"").toUpperCase();
  return (id.length===10 || id.length===13) ? id : "";
}
function bookKey(book) { return String(book.sno ?? book.title ?? Math.random()); }
function accessUrl(book) { return validUrl(book.doi_url); }

async function loadBooks() {
  try {
    const response = await fetch("ebooks.json");
    if (!response.ok) throw new Error("Could not load ebooks.json");
    allBooks = await response.json();
    initPortal();
  } catch (error) {
    $("resultsCount").textContent = "Collection data could not be loaded.";
    $("bookGrid").innerHTML = '<p class="load-error">Please check that ebooks.json is present in the project and that the site is opened through a web server or GitHub Pages.</p>';
  }
}

function initPortal() {
  $("headerTotal").textContent = allBooks.length.toLocaleString("en-IN");
  $("statBooks").textContent = allBooks.length.toLocaleString("en-IN");
  const publishers = [...new Set(allBooks.map(b=>clean(b.publisher)).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  const subjects = new Set();
  allBooks.forEach(b => splitSubjects(b.subject).forEach(s=>subjects.add(s)));
  const years = [...new Set(allBooks.map(b=>clean(b.year)).filter(v=>/^\d{4}$/.test(v)))].sort((a,b)=>Number(b)-Number(a));
  $("statPublishers").textContent = publishers.length;
  $("statSubjects").textContent = subjects.size.toLocaleString("en-IN");
  fillSelect("publisherFilter",publishers,"All publishers");
  fillSelect("subjectFilter",[...subjects].sort((a,b)=>a.localeCompare(b)),"All subjects");
  fillSelect("yearFilter",years,"All years");
  $("footerYear").textContent = new Date().getFullYear();
  filteredBooks = allBooks.slice();
  renderDailyShelf();
  render();
  track("portal_visit");
  bindEvents();
}
function renderDailyShelf() {
  const shelf=$("dailyBookShelf");
  if(!shelf || !allBooks.length) return;
  const now=new Date();
  const dateKey=`${now.getFullYear()}-${now.getMonth()+1}-${now.getDate()}`;
  $("dailyDate").textContent=now.toLocaleDateString("en-IN",{day:"numeric",month:"short"});
  // A date-seeded shuffle keeps the same selection all day and refreshes it tomorrow.
  let seed=[...dateKey].reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,7);
  const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  const candidates=allBooks.filter(b=>clean(b.title));
  for(let i=candidates.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[candidates[i],candidates[j]]=[candidates[j],candidates[i]];}
  // Select a daily count between 5 and 10; the date seed keeps it stable all day.
  const dailyCount=5+Math.floor(random()*6);
  const picks=candidates.slice(0,dailyCount);
  shelf.innerHTML=picks.map(book=>{
    const index=allBooks.indexOf(book),title=clean(book.title)||"Untitled e-book";
    return `<button class="daily-book" type="button" data-feature-index="${index}" aria-label="View ${esc(title)}">
      <span class="daily-cover"><span class="cover-fallback">NIT<small>E-BOOK</small></span></span>
      <span class="daily-book-title">${esc(title)}</span><span class="daily-book-author">${esc(book.author||"Author not listed")}</span>
    </button>`;
  }).join("");
  shelf.querySelectorAll(".daily-book").forEach(card=>card.addEventListener("click",()=>openBook(Number(card.dataset.featureIndex))));
  picks.forEach(book=>loadCover(book));
}

function splitSubjects(value) {
  return clean(value).split(/[;,|]/).map(s=>s.trim()).filter(Boolean);
}
function fillSelect(id,values,label) {
  const select=$(id);
  select.innerHTML = `<option value="">${label}</option>` + values.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join("");
}
function bindEvents() {
  $("searchInput").addEventListener("input",()=>{
    $("clearSearch").hidden=!$("searchInput").value;
    applyFilters();
    showSuggestions($("searchInput").value);
  });
  $("searchInput").addEventListener("keydown",handleSuggestionKeys);
  $("searchInput").addEventListener("focus",()=>{
    if($("searchInput").value.trim().length>=2) showSuggestions($("searchInput").value);
  });
  document.addEventListener("click",e=>{
    if(!e.target.closest(".search-area")) hideSuggestions();
  });
  $("clearSearch").addEventListener("click",()=>{
    $("searchInput").value=""; $("clearSearch").hidden=true;
    hideSuggestions(); applyFilters(); $("searchInput").focus();
  });
  ["publisherFilter","subjectFilter","yearFilter"].forEach(id=>$(id).addEventListener("change",applyFilters));
  $("resetFilters").addEventListener("click",resetFilters);
  $("emptyReset").addEventListener("click",resetFilters);
  $("prevPage").addEventListener("click",()=>{if(currentPage>1){currentPage--;render();window.scrollTo({top:$("bookGrid").offsetTop-100,behavior:"smooth"});}});
  $("nextPage").addEventListener("click",()=>{if(currentPage<Math.ceil(filteredBooks.length/PAGE_SIZE)){currentPage++;render();window.scrollTo({top:$("bookGrid").offsetTop-100,behavior:"smooth"});}});
  $("modalClose").addEventListener("click",closeModal);
  $("bookModal").addEventListener("click",e=>{if(e.target===$("bookModal"))closeModal();});
  document.addEventListener("keydown",e=>{if(e.key==="Escape")closeModal();});
}

function showSuggestions(query) {
  const panel=$("searchSuggestions"), input=$("searchInput"), q=norm(query);
  activeSuggestion=-1;
  if(q.length<2) { hideSuggestions(); return; }

  // Suggest matching titles first, with author and publisher as supporting search fields.
  const seen=new Set();
  suggestionItems=[];
  for(const book of allBooks) {
    const title=clean(book.title);
    if(!title) continue;
    const titleMatch=norm(title).includes(q);
    const authorMatch=norm(book.author).includes(q);
    const publisherMatch=norm(book.publisher).includes(q);
    if(!titleMatch && !authorMatch && !publisherMatch) continue;
    const key=norm(title)+"|"+norm(book.author);
    if(seen.has(key)) continue;
    seen.add(key);
    suggestionItems.push({book,title,matchType:titleMatch?"Title":authorMatch?"Author":"Publisher"});
    if(suggestionItems.length>=8) break;
  }

  if(!suggestionItems.length) {
    panel.innerHTML='<div class="suggestion-footer">No title suggestions found. Press Enter to view matching records.</div>';
    panel.hidden=false; input.setAttribute("aria-expanded","true"); return;
  }
  panel.innerHTML=suggestionItems.map((item,index)=>`
    <button type="button" class="search-suggestion" role="option" aria-selected="false" data-suggestion="${index}">
      <span class="search-suggestion-icon">⌕</span>
      <span class="search-suggestion-copy">
        <span class="search-suggestion-title">${esc(item.title)}</span>
        <span class="search-suggestion-meta">${esc(item.book.author||"Author not listed")} · ${esc(item.book.publisher||"Publisher not listed")} · ${esc(item.matchType)}</span>
      </span>
    </button>`).join("")+
    `<div class="suggestion-footer">Showing up to ${suggestionItems.length} suggestions · Use ↑ ↓ and Enter to select</div>`;
  panel.hidden=false;
  input.setAttribute("aria-expanded","true");
  panel.querySelectorAll("[data-suggestion]").forEach(button=>{
    button.addEventListener("click",()=>selectSuggestion(Number(button.dataset.suggestion)));
  });
}
function hideSuggestions() {
  const panel=$("searchSuggestions");
  if(panel) { panel.hidden=true; $("searchInput").setAttribute("aria-expanded","false"); }
  activeSuggestion=-1;
}
function highlightSuggestion() {
  const buttons=[...$("searchSuggestions").querySelectorAll("[data-suggestion]")];
  buttons.forEach((button,index)=>{
    const active=index===activeSuggestion;
    button.classList.toggle("active",active);
    button.setAttribute("aria-selected",String(active));
  });
  if(activeSuggestion>=0) buttons[activeSuggestion]?.scrollIntoView({block:"nearest"});
}
function selectSuggestion(index) {
  const item=suggestionItems[index];
  if(!item) return;
  $("searchInput").value=item.title;
  $("clearSearch").hidden=false;
  hideSuggestions();
  applyFilters();
  $("searchInput").focus();
}
function handleSuggestionKeys(event) {
  if($("searchSuggestions").hidden) return;
  const count=suggestionItems.length;
  if(event.key==="ArrowDown" && count) {
    event.preventDefault(); activeSuggestion=Math.min(activeSuggestion+1,count-1); highlightSuggestion();
  } else if(event.key==="ArrowUp" && count) {
    event.preventDefault(); activeSuggestion=Math.max(activeSuggestion-1,0); highlightSuggestion();
  } else if(event.key==="Enter" && activeSuggestion>=0) {
    event.preventDefault(); selectSuggestion(activeSuggestion);
  } else if(event.key==="Escape") {
    hideSuggestions();
  }
}

function resetFilters() {
  hideSuggestions();
  $("searchInput").value=""; $("clearSearch").hidden=true;
  $("publisherFilter").value=""; $("subjectFilter").value=""; $("yearFilter").value="";
  applyFilters();
}
function applyFilters() {
  const q=norm($("searchInput").value), publisher=$("publisherFilter").value, subject=$("subjectFilter").value, year=$("yearFilter").value;
  filteredBooks=allBooks.filter(b=>{
    if(publisher && clean(b.publisher)!==publisher)return false;
    if(year && clean(b.year)!==year)return false;
    if(subject && !splitSubjects(b.subject).includes(subject))return false;
    if(q) {
      const hay=[b.title,b.author,b.publisher,b.subject,b.isbn,b.eisbn,b.doi_url,b.year,b.edition].map(norm).join(" ");
      if(!hay.includes(q))return false;
    }
    return true;
  });
  currentPage=1; render();
  if(q.length>=3) track("search",null,{search_term:q.slice(0,100)});
}
function render() {
  const total=filteredBooks.length, pages=Math.max(1,Math.ceil(total/PAGE_SIZE));
  currentPage=Math.min(currentPage,pages);
  const start=(currentPage-1)*PAGE_SIZE, pageBooks=filteredBooks.slice(start,start+PAGE_SIZE);
  $("resultsCount").innerHTML=`Showing <strong>${total?start+1:0}–${Math.min(start+PAGE_SIZE,total)}</strong> of <strong>${total.toLocaleString("en-IN")}</strong> titles`;
  $("pageInfo").textContent=`Page ${currentPage} of ${pages}`;
  $("prevPage").disabled=currentPage<=1; $("nextPage").disabled=currentPage>=pages;
  $("bookGrid").hidden=total===0; $("emptyState").hidden=total!==0;
  $("bookGrid").innerHTML=pageBooks.map(cardHTML).join("");
  $("activeFilters").innerHTML=[
    $("publisherFilter").value,$("subjectFilter").value,$("yearFilter").value,$("searchInput").value.trim()
  ].filter(Boolean).map(v=>`<span class="filter-chip">${esc(v)}</span>`).join("");
  pageBooks.forEach(book=>loadCover(book));
  $("bookGrid").querySelectorAll(".book-card").forEach(card=>{
    card.addEventListener("click",()=>openBook(Number(card.dataset.index)));
    card.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();openBook(Number(card.dataset.index));}});
  });
}
function cardHTML(book) {
  const index=allBooks.indexOf(book), title=clean(book.title)||"Untitled e-book";
  const cover=coverCache.get(bookKey(book));
  return `<article class="book-card" data-index="${index}" tabindex="0" role="button" aria-label="View details for ${esc(title)}">
    <div class="cover-wrap"><span class="publisher-tag">${esc(book.publisher||"Publisher not listed")}</span>
      ${cover?`<img src="${esc(cover)}" alt="Cover of ${esc(title)}" loading="lazy" referrerpolicy="no-referrer">`:`<div class="cover-fallback">NIT<small>E-BOOK</small></div>`}
    </div>
    <div class="card-body"><h3 class="card-title">${esc(title)}</h3><div class="card-author">${esc(book.author||"Author not listed")}</div>
      <div class="card-meta"><span>${esc(book.year||"Year n/a")}</span><span>${esc(splitSubjects(book.subject)[0]||"E-book")}</span></div>
      <span class="card-open">VIEW BOOK DETAILS ↗</span>
    </div></article>`;
}
async function loadCover(book) {
  const key=bookKey(book);
  if(coverCache.has(key)) return;
  const ids=[identifier(book.isbn),identifier(book.eisbn)].filter((v,i,a)=>v&&a.indexOf(v)===i);
  let cover="";

  // Try exact ISBN/eISBN matches first.
  for(const isbn of ids) {
    cover=await googleBooksCover(`isbn:${isbn}`,book);
    if(cover && await imageExists(cover)) break;
    cover="";
    for(const size of ["L","M","S"]) {
      const candidate=openLibraryCover(isbn,size);
      if(await imageExists(candidate)) { cover=candidate; break; }
    }
    if(cover) break;
  }

  // E-book ISBNs are not always indexed as print ISBNs; try title and author.
  if(!cover && clean(book.title)) {
    const terms=`intitle:${clean(book.title)}${clean(book.author) ? " inauthor:"+clean(book.author) : ""}`;
    cover=await googleBooksCover(terms,book);
    if(cover && !(await imageExists(cover))) cover="";
  }

  coverCache.set(key,cover||"");
  const card=$("bookGrid").querySelector(`[data-index="${allBooks.indexOf(book)}"] .cover-wrap`);
  if(card && cover) {
    card.innerHTML=`<span class="publisher-tag">${esc(book.publisher||"Publisher not listed")}</span><img src="${esc(cover)}" alt="Cover of ${esc(book.title||"book")}" loading="lazy" referrerpolicy="no-referrer">`;
    card.querySelector("img").addEventListener("error",()=>showCoverFallback(card,book),{once:true});
  }
  const dailyCard=$("dailyBookShelf")?.querySelector(`[data-feature-index="${allBooks.indexOf(book)}"] .daily-cover`);
  if(dailyCard && cover) {
    dailyCard.innerHTML=`<img src="${esc(cover)}" alt="Cover of ${esc(book.title||"book")}" loading="lazy" referrerpolicy="no-referrer">`;
    dailyCard.querySelector("img").addEventListener("error",()=>{dailyCard.innerHTML='<span class="cover-fallback">NIT<small>E-BOOK</small></span>';},{once:true});
  }
}
function showCoverFallback(container,book) {
  if(!container) return;
  container.innerHTML=`<span class="publisher-tag">${esc(book.publisher||"Publisher not listed")}</span><div class="cover-fallback">NIT<small>E-BOOK</small></div>`;
}
async function googleBooksCover(query,book) {
  try {
    const url=`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=10`;
    const res=await fetch(url);
    if(!res.ok) return "";
    const data=await res.json();
    const items=data.items||[];
    if(!items.length) return "";
    const expected=norm(book.title).replace(/[^a-z0-9]+/g," ").trim();
    const author=norm(book.author);
    const scored=items.map(item=>{
      const info=item.volumeInfo||{};
      const got=norm(info.title).replace(/[^a-z0-9]+/g," ").trim();
      const authors=(info.authors||[]).map(norm).join(" ");
      let score=0;
      if(got && expected && (got===expected || got.includes(expected) || expected.includes(got))) score+=5;
      if(author && authors && (authors.includes(author) || author.includes(authors))) score+=2;
      if(info.imageLinks) score+=1;
      return {info,score};
    }).sort((a,b)=>b.score-a.score);
    const match=scored.find(x=>x.info.imageLinks && x.score>=1);
    const links=match?.info.imageLinks;
    const candidate=links?.extraLarge||links?.large||links?.medium||links?.thumbnail||links?.smallThumbnail||"";
    return validUrl(candidate.replace(/^http:/,"https:").replace("&edge=curl",""));
  } catch { return ""; }
}
function openLibraryCover(isbn,size="L") {
  return `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(isbn)}-${size}.jpg?default=false`;
}
function imageExists(url) {
  return new Promise(resolve=>{
    if(!url) return resolve(false);
    const img=new Image();
    const timer=setTimeout(()=>{img.src="";resolve(false);},3500);
    img.onload=()=>{clearTimeout(timer);resolve(img.naturalWidth>40 && img.naturalHeight>40);};
    img.onerror=()=>{clearTimeout(timer);resolve(false);};
    img.src=url;
  });
}
function openBook(index) {
  const b=allBooks[index]; if(!b)return;
  $("modalTitle").textContent=b.title||"Untitled e-book";
  const rows=[["Author",b.author],["Publisher",b.publisher],["Year",b.year],["Edition",b.edition],["Subject",b.subject],["ISBN",b.isbn],["eISBN",b.eisbn],["DOI / URL",b.doi_url],["Remarks",b.remarks]];
  $("modalDetails").innerHTML=rows.filter(([k,v])=>clean(v)).map(([k,v])=>`<dt>${k}</dt><dd>${k==="DOI / URL"&&validUrl(v)?`<a href="${esc(validUrl(v))}" target="_blank" rel="noopener noreferrer">${esc(v)}</a>`:esc(v)}</dd>`).join("");
  const cover=coverCache.get(bookKey(b));
  $("modalCover").hidden=!cover; $("modalCoverFallback").hidden=!!cover;
  if(cover){
    $("modalCover").src=cover;
    $("modalCover").onerror=()=>{$("modalCover").hidden=true;$("modalCoverFallback").hidden=false;};
  } else {$("modalCover").removeAttribute("src");$("modalCover").onerror=null;}
  const link=accessUrl(b);
  $("modalAccess").href=link||"#";
  $("modalAccess").textContent=link?"Access e-book ↗":"No access URL listed";
  $("modalAccess").style.pointerEvents=link?"auto":"none";
  $("modalAccess").style.opacity=link?"1":".5";
  $("modalAccess").onclick=()=>{if(link)track("access_click",b);else return false;};
  $("bookModal").hidden=false;
  track("book_view",b);
}
function closeModal(){$("bookModal").hidden=true;}
async function track(eventType,book=null,extra={}) {
  const cfg=CONFIG.analytics||{};
  if(!cfg.enabled||!cfg.supabaseUrl||!cfg.supabaseAnonKey)return;
  try {
    let visitorId=sessionStorage.getItem("nitt_ebook_visitor");
    if(!visitorId){visitorId=(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(16).slice(2));sessionStorage.setItem("nitt_ebook_visitor",visitorId);}
    const payload={
      event_type:eventType, visitor_id:visitorId,
      book_sno:book?.sno==null?null:String(book.sno),
      publisher:book?.publisher||null,
      subject:book?.subject||null,
      search_term:extra.search_term||null,
      page_path:location.pathname
    };
    await fetch(`${cfg.supabaseUrl.replace(/\/$/,"")}/rest/v1/portal_events`,{
      method:"POST",headers:{"Content-Type":"application/json","apikey":cfg.supabaseAnonKey,"Authorization":`Bearer ${cfg.supabaseAnonKey}`,"Prefer":"return=minimal"},body:JSON.stringify(payload),keepalive:true
    });
  } catch(e) { /* Analytics must never interrupt catalogue browsing. */ }
}
loadBooks();
