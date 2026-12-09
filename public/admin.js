let data={},active="dashboard";
const $=s=>document.querySelector(s), money=n=>Number(n||0).toLocaleString("fr-DZ")+" دج", esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const tabs=[['dashboard','نظرة عامة'],['orders','الطلبيات'],['products','المنتجات والمخزون'],['expenses','المصاريف'],['courses','التكوينات'],['registrations','التسجيلات'],['reviews','التقييمات'],['coupons','الكوبونات']];
async function init(){
 try {
  const r=await fetch('/api/admin/me',{credentials:'same-origin',cache:'no-store'});
  const d=await r.json();
  if(d.loggedIn) await showPanel();
 } catch(err) {
  showLoginMessage('تعذر الاتصال بالخادم. حدّثي الصفحة وحاولي مجدداً.');
 }
}
function showLoginMessage(message){
 const box=$('#loginBox');
 let note=$('#loginMessage');
 if(!note){note=document.createElement('p');note.id='loginMessage';note.className='adminHint';box.appendChild(note)}
 note.textContent=message;
}
$('#login').onsubmit=async e=>{
 e.preventDefault();
 const button=e.target.querySelector('button[type="submit"],button:not([type])');
 if(button)button.disabled=true;
 try {
  const r=await fetch('/api/admin/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});
  const d=await r.json();
  if(!r.ok){showLoginMessage(d.error||'تعذر تسجيل الدخول');return}
  const ok=await showPanel();
  if(!ok)showLoginMessage('تم قبول بيانات الدخول لكن المتصفح لم يرسل ملف الجلسة. افتحي الموقع بنفس العنوان (localhost مع localhost، ورابط HTTPS مع رابط الاستضافة) وتأكدي من تفعيل ملفات تعريف الارتباط.');
 } catch(err) { showLoginMessage('تعذر الاتصال بالخادم. حاولي مجدداً.'); }
 finally { if(button)button.disabled=false; }
};
async function showPanel(){
 const loaded=await refresh();
 if(!loaded){$('#panel').hidden=true;$('#loginBox').hidden=false;return false}
 $('#loginBox').hidden=true;$('#panel').hidden=false;return true;
}
async function refresh(){
 try {
  const r=await fetch('/api/admin/data',{credentials:'same-origin',cache:'no-store'});
  if(r.status===401){$('#panel').hidden=true;$('#loginBox').hidden=false;return false}
  if(!r.ok){showLoginMessage('تعذر تحميل بيانات الإدارة ('+r.status+').');return false}
  data=await r.json();data.expenses=data.expenses||[];render();return true;
 } catch(err) { showLoginMessage('تعذر الاتصال ببيانات الإدارة. تحققي من اتصال الخادم.');return false; }
}
function tab(t){if(window.barcodeScanActive)stopBarcodeCamera();active=t;render()}
function nav(){return `<div class="adminNav">${tabs.map(([id,label])=>`<button class="filter ${active===id?'active':''}" onclick="tab('${id}')">${label}</button>`).join('')}<button class="filter" onclick="exportBackup()">نسخة احتياطية</button><button class="filter" onclick="exportOrdersCSV()">تصدير الطلبات CSV</button><button class="filter" onclick="logout()">خروج</button></div>`}
function totals(){let completed=(data.orders||[]).filter(o=>o.status==='مكتمل');let revenue=completed.reduce((s,o)=>s+Number(o.total||0),0);let cost=completed.reduce((s,o)=>s+(o.items||[]).reduce((a,i)=>a+Number(i.costPrice||0)*Number(i.quantity||0),0),0);let expenses=data.expenses.reduce((s,x)=>s+Number(x.amount||0),0);let pending=(data.orders||[]).filter(o=>!['مكتمل','ملغي'].includes(o.status)).length;let profit=revenue-cost-expenses;return {revenue,cost,expenses,pending,profit,orders:completed.length}}
function dashboard(){let t=totals();return `<h2>ملخص المتجر</h2><p class="adminHint">المداخيل تُحسب من الطلبيات التي حالتها «مكتمل» فقط. سجّلي سعر الشراء والمصاريف للحصول على ربح أقرب للدقة.</p><div class="statsGrid"><article class="stat"><small>المداخيل المحصّلة</small><b>${money(t.revenue)}</b><span>${t.orders} طلب مكتمل</span></article><article class="stat"><small>تكلفة البضاعة المباعة</small><b>${money(t.cost)}</b><span>حسب سعر الشراء المسجل</span></article><article class="stat"><small>مجموع المصاريف</small><b>${money(t.expenses)}</b><span>${data.expenses.length} مصروف</span></article><article class="stat highlight"><small>الربح الصافي التقديري</small><b>${money(t.profit)}</b><span>المداخيل − تكلفة البضاعة − المصاريف</span></article><article class="stat"><small>الطلبيات قيد المتابعة</small><b>${t.pending}</b><span>لا تشمل المكتمل والملغي</span></article><article class="stat"><small>المنتجات المسجلة</small><b>${data.products.length}</b><span>${data.products.filter(p=>Number(p.stock)<=3).length} مخزون منخفض (3 أو أقل)</span></article></div><div class="adminColumns"><section class="adminPanel"><h3>آخر الطلبيات</h3>${(data.orders||[]).slice(0,5).map(orderCard).join('')||'<p>لا توجد طلبيات.</p>'}</section><section class="adminPanel"><h3>تنبيهات المخزون</h3>${data.products.filter(p=>Number(p.stock)<=3).map(p=>`<p class="alertRow">${esc(p.name)} <b>${Number(p.stock)} متبقي</b></p>`).join('')||'<p>كل المنتجات مخزونها جيد.</p>'}</section></div>`}
function orderCard(o){return `<article class="course adminItem"><div class="itemHead"><b>#${o.id} · ${esc(o.customer)}</b><strong>${money(o.total)}</strong></div><p>${esc(o.phone)} · ${esc(o.address)}</p><p>${(o.items||[]).map(i=>esc(i.name)+' × '+i.quantity).join('، ')}</p><label>حالة الطلب <select onchange="status(${o.id},this.value)">${['جديد','تم التأكيد','قيد التحضير','تم الإرسال','مكتمل','ملغي'].map(s=>`<option ${o.status===s?'selected':''}>${s}</option>`).join('')}</select></label><small>${new Date(o.createdAt).toLocaleString('ar-DZ')}</small></article>`}
function productsView(){return `<h2>المنتجات والمخزون + Barcode</h2>
<section class="adminPanel barcodePanel"><h3>🔎 البحث السريع بالسكانير</h3><p class="adminHint">استعملي سكانير USB وامسحي الكود في الخانة، أو افتحي كاميرا الهاتف/الحاسوب.</p>
<div class="barcodeSearch"><input id="barcodeLookup" placeholder="امسحي أو اكتبي Barcode ثم Enter" autocomplete="off"><button class="goldBtn" onclick="lookupBarcode()">بحث</button><button class="filter" onclick="startBarcodeCamera()">📷 كاميرا</button></div><div id="barcodeResult" aria-live="polite"></div><video id="barcodeVideo" class="barcodeVideo" playsinline hidden></video><button id="stopBarcodeCamera" class="filter danger" onclick="stopBarcodeCamera()" hidden>إيقاف الكاميرا</button></section>
<form id="addProduct" class="adminForm"><h3>إضافة منتج جديد</h3><p class="adminHint">التسعير يدوي: اكتبي سعر البيع بنفسك. عند مسح Barcode مسجل يظهر اسم المنتج وسعره مباشرة.</p><div class="formGrid">
<input name="name" placeholder="اسم المنتج" required><input name="barcode" id="newProductBarcode" placeholder="Barcode (امسحيه أو اتركيه للتوليد)">
<input name="category" placeholder="الصنف: ماكياج / عناية / عطور" required><input name="price" type="number" min="0" step="1" placeholder="سعر البيع بالدينار (يدوي)" required>
<input name="costPrice" type="number" min="0" step="1" placeholder="سعر الشراء بالدينار"><input name="stock" type="number" min="0" placeholder="الكمية في المخزون">
<input name="sku" placeholder="رمز داخلي SKU"><input name="supplier" placeholder="المورد"><input name="image" id="newProductImageUrl" placeholder="رابط صورة المنتج (أو ارفعي صورة)"><label class="imageUploadField">📷 تصوير / اختيار صورة المنتج<input id="newProductImageFile" type="file" accept="image/*" capture="environment" onchange="uploadProductImage(this,'newProductImageUrl','newProductImagePreview')"></label><img id="newProductImagePreview" class="productImagePreview" alt="معاينة صورة المنتج" hidden><textarea name="description" placeholder="وصف المنتج"></textarea></div><button class="goldBtn" type="submit">حفظ المنتج والباركود</button></form>
<h3>قائمة المنتجات (${data.products.length})</h3><div class="barcodeSearch"><input id="productFilter" placeholder="بحث بالاسم أو Barcode أو SKU"></div><div id="productList">${productCards(data.products)}</div>`}
function productCards(list){return list.map(p=>`<article class="course adminItem"><div class="itemHead"><b>${esc(p.name)}</b><span class="stockBadge ${Number(p.stock)<=3?'low':''}">المخزون: ${p.stock}</span></div><p>الصنف: ${esc(p.category)} · البيع: <b>${money(p.price)}</b> · الشراء: ${money(p.costPrice)}</p><p>Barcode: <b class="codeText">${esc(p.barcode||'غير مسجل')}</b> · SKU: ${esc(p.sku||'—')}</p><p>المورد: ${esc(p.supplier||'—')} · الحالة: ${p.active?'ظاهر في المتجر':'مخفي'}</p><div class="adminProductImage">${p.image?`<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy">`:'<span>لا توجد صورة</span>'}<label class="filter imagePickButton">📷 تغيير الصورة<input type="file" accept="image/*" capture="environment" onchange="uploadExistingProductImage(${p.id},this)"></label></div><div class="barcodeLabel"><svg id="barcode-${p.id}" class="barcodeSvg"></svg><small>${esc(p.name)} · ${money(p.price)}</small></div><div class="adminActions"><button class="filter" onclick="printBarcode(${p.id})">طباعة الملصق</button><button class="filter" onclick="editProduct(${p.id})">تعديل</button><button class="filter" onclick="toggleProduct(${p.id},${!p.active})">${p.active?'إخفاء':'إظهار'}</button><button class="filter danger" onclick="delProduct(${p.id})">حذف</button></div></article>`).join('')||'<p>لا توجد منتجات.</p>'}
function filterProducts(q){let s=String(q||'').trim().toLowerCase();let list=data.products.filter(p=>[p.name,p.barcode,p.sku,p.category].some(v=>String(v||'').toLowerCase().includes(s)));$('#productList').innerHTML=productCards(list);renderBarcodes(list)}
function renderBarcodes(list=data.products){if(!window.JsBarcode)return;list.forEach(p=>{if(p.barcode){let el=document.getElementById('barcode-'+p.id);if(el)try{JsBarcode(el,String(p.barcode),{format:/^\d{13}$/.test(String(p.barcode))?'EAN13':'CODE128',width:1.6,height:42,displayValue:true,fontSize:11,margin:3});}catch(e){el.innerHTML=''}}})}
function normalizeBarcode(value){return String(value??'').trim().replace(/\s+/g,'').toUpperCase()}
function lookupBarcode(){
 const input=$('#barcodeLookup'),code=normalizeBarcode(input?.value);
 if(!code)return;
 const p=data.products.find(x=>normalizeBarcode(x.barcode)===code||normalizeBarcode(x.sku)===code);
 const box=$('#barcodeResult');if(!box)return;
 if(p){
  box.innerHTML=`<article class="barcodeFound"><b>${esc(p.name)}</b><strong>${money(p.price)}</strong><span>الباركود: ${esc(p.barcode||'—')} · المخزون: ${Number(p.stock)||0} · ${p.active?'متوفر في المتجر':'مخفي'}</span><div class="adminActions"><button class="filter" onclick="adjustStock(${p.id},1)">＋ زيادة المخزون</button><button class="filter" onclick="adjustStock(${p.id},-1)">－ إنقاص المخزون</button><button class="filter" onclick="editProduct(${p.id})">تعديل المنتج</button></div></article>`;
 }else{
  box.innerHTML=`<p class="barcodeMissing">هذا الكود غير مسجل. تم نقله إلى خانة Barcode لإضافة منتج جديد.</p>`;
  const target=$('#newProductBarcode');if(target){target.value=code;target.focus()}
 }
}
async function adjustStock(id,direction){
 const p=data.products.find(x=>x.id===id);if(!p)return;
 const amount=prompt(direction>0?'كمية الإضافة إلى المخزون':'كمية الخصم من المخزون','1');
 if(amount===null)return;
 const qty=Number(amount);
 if(!Number.isInteger(qty)||qty<1)return alert('أدخلي كمية صحيحة أكبر من صفر.');
 const stock=Number(p.stock)||0,next=stock+(direction*qty);
 if(next<0)return alert('لا يمكن أن يصبح المخزون أقل من صفر.');
 const r=await fetch('/api/admin/products/'+id,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({stock:next})});
 const result=await r.json().catch(()=>({}));
 if(!r.ok)return alert(result.error||'تعذر تحديث المخزون.');
 await refresh();
 const search=$('#barcodeLookup');if(search){search.value=normalizeBarcode(p.barcode);lookupBarcode()}
}
function makeEAN13(){
 const used=new Set(data.products.map(p=>normalizeBarcode(p.barcode)));
 for(let attempt=0;attempt<100;attempt++){
  const base='200'+Array.from({length:9},()=>Math.floor(Math.random()*10)).join('');
  let sum=0;for(let i=0;i<12;i++)sum+=Number(base[i])*(i%2?3:1);
  const code=base+((10-sum%10)%10);
  if(!used.has(code))return code;
 }
 let counter=1;
 while(counter<1000000){
  const base=('200'+String(Date.now()).slice(-6)+String(counter).padStart(3,'0')).slice(0,12);
  let sum=0;for(let i=0;i<12;i++)sum+=Number(base[i])*(i%2?3:1);
  const code=base+((10-sum%10)%10);
  if(!used.has(code))return code;
  counter++;
 }
 throw new Error('تعذر توليد Barcode جديد. حاولي مرة أخرى.');
}
async function startBarcodeCamera(){if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){alert('الكاميرا تحتاج رابط HTTPS أو localhost. استعملي سكانير USB أو اكتبي الكود.');return}if(!('BarcodeDetector'in window)){alert('قارئ الباركود بالكاميرا غير مدعوم في هذا المتصفح. استعملي سكانير USB أو متصفح Chrome/Edge حديثاً.');return}try{const supported=await BarcodeDetector.getSupportedFormats();const formats=['ean_13','ean_8','upc_a','upc_e','code_128','code_39','qr_code'].filter(x=>supported.includes(x));const detector=new BarcodeDetector({formats});const video=$('#barcodeVideo');const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}}});video.srcObject=stream;video.hidden=false;$('#stopBarcodeCamera').hidden=false;await video.play();window.barcodeScanActive=true;const scan=async()=>{if(!window.barcodeScanActive)return;try{const codes=await detector.detect(video);if(codes.length){$('#barcodeLookup').value=codes[0].rawValue;lookupBarcode();stopBarcodeCamera();return}}catch(e){}requestAnimationFrame(scan)};requestAnimationFrame(scan)}catch(e){alert('تعذر فتح الكاميرا. اسمحي للموقع باستعمال الكاميرا أو استعملي سكانير USB.')}}
function stopBarcodeCamera(){window.barcodeScanActive=false;const v=$('#barcodeVideo');if(v&&v.srcObject){v.srcObject.getTracks().forEach(t=>t.stop());v.srcObject=null;v.hidden=true}const b=$('#stopBarcodeCamera');if(b)b.hidden=true}
function printBarcode(id){const p=data.products.find(x=>x.id===id);if(!p)return;if(!p.barcode)return alert('لا يوجد Barcode لهذا المنتج. عدّليه أولاً.');const format=/^\d{13}$/.test(String(p.barcode))?'EAN13':'CODE128';const w=window.open('','_blank','width=420,height=320');if(!w)return alert('اسمحي بالنوافذ المنبثقة لطباعة الملصق.');w.document.write(`<html><head><title>Label</title><script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"><\\/script><style>body{font-family:Arial;text-align:center;padding:18px}.label{width:70mm;margin:auto;border:1px dashed #bbb;padding:8px}h3{font-size:15px;margin:3px}p{margin:3px;font-weight:bold}</style></head><body><div class="label"><h3>${esc(p.name)}</h3><svg id="bc"></svg><p>${money(p.price)}</p></div><script>JsBarcode('#bc',${JSON.stringify(String(p.barcode))},{format:${JSON.stringify(format)},width:2,height:55,displayValue:true});setTimeout(()=>print(),500)<\\/script></body></html>`);w.document.close()}
function expensesView(){return `<h2>المصاريف</h2><p class="adminHint">سجّلي مصاريف المحل مثل شراء البضاعة، التغليف، التوصيل، الإعلانات أو غيرها.</p><form id="addExpense" class="adminForm"><h3>إضافة مصروف</h3><div class="formGrid"><input name="title" placeholder="عنوان المصروف" required><input name="amount" type="number" min="1" placeholder="المبلغ بالدينار" required><select name="category"><option>شراء بضاعة</option><option>توصيل</option><option>تغليف</option><option>إعلانات</option><option>كراء وفواتير</option><option>أخرى</option></select><input name="note" placeholder="ملاحظة اختيارية"></div><button class="goldBtn">حفظ المصروف</button></form><h3>سجل المصاريف — المجموع: ${money(totals().expenses)}</h3>${data.expenses.map(x=>`<article class="course adminItem"><div class="itemHead"><b>${esc(x.title)}</b><strong>${money(x.amount)}</strong></div><p>${esc(x.category)} · ${esc(x.note||'')}</p><small>${new Date(x.createdAt).toLocaleString('ar-DZ')}</small><button class="filter danger" onclick="delExpense(${x.id})">حذف</button></article>`).join('')||'<p>لم تسجلي أي مصاريف بعد.</p>'}`}
function coursesView(){return `<h2>إدارة التكوينات</h2><form id="addCourse" class="adminForm"><h3>إضافة تكوين</h3><div class="formGrid"><input name="title" placeholder="اسم التكوين" required><input name="level" placeholder="المستوى"><input name="price" type="number" min="0" placeholder="السعر"><input name="duration" placeholder="المدة"><textarea name="description" placeholder="الوصف"></textarea></div><button class="goldBtn">إضافة التكوين</button></form>${data.courses.map(c=>`<article class="course adminItem"><b>${esc(c.title)}</b><p>${esc(c.level)} · ${money(c.price)} · ${esc(c.duration)}</p><button class="filter danger" onclick="delCourse(${c.id})">حذف</button></article>`).join('')}`}

function couponsView(){return `<h2>إدارة كوبونات التخفيض</h2><p class="adminHint">أنشئي أكواد خصم خاصة بك. يمكنك تحديد نسبة أو مبلغ ثابت، الحد الأدنى للطلب، سقف الخصم، عدد الاستعمالات وتاريخ الانتهاء.</p><form id="addCoupon" class="adminForm"><h3>إنشاء كوبون جديد</h3><div class="formGrid"><input name="code" placeholder="CODE مثلاً SUMMER15" minlength="3" maxlength="24" required><select name="type"><option value="percent">نسبة مئوية %</option><option value="fixed">مبلغ ثابت بالدينار</option></select><input name="value" type="number" min="1" step="1" placeholder="قيمة التخفيض" required><input name="minOrder" type="number" min="0" step="1" placeholder="الحد الأدنى للطلب (0 بلا حد)"><input name="maxDiscount" type="number" min="0" step="1" placeholder="أقصى خصم (0 بلا سقف)"><input name="usageLimit" type="number" min="0" step="1" placeholder="عدد الاستعمالات (0 بلا حد)"><label>تاريخ الانتهاء <input name="expiresAt" type="date"></label><label><input name="active" type="checkbox" checked> الكوبون مفعّل</label></div><button class="goldBtn">إنشاء الكوبون</button></form><h3>الكوبونات الحالية (${(data.coupons||[]).length})</h3>${(data.coupons||[]).map(c=>`<article class="course adminItem"><div class="itemHead"><b class="codeText">${esc(c.code)}</b><strong>${c.type==='percent'?Number(c.value)+'%':money(c.value)}</strong></div><p>الحد الأدنى: ${money(c.minOrder)} · أقصى خصم: ${Number(c.maxDiscount)>0?money(c.maxDiscount):'بلا سقف'}</p><p>الاستعمالات: ${Number(c.usageCount||0)} / ${Number(c.usageLimit)>0?c.usageLimit:'غير محدود'} · الانتهاء: ${esc(c.expiresAt||'بلا تاريخ')}</p><p>الحالة: <b>${c.active?'مفعّل':'متوقف'}</b></p><div class="adminActions"><button class="filter" onclick="editCoupon(${c.id})">تعديل</button><button class="filter" onclick="toggleCoupon(${c.id},${!c.active})">${c.active?'إيقاف':'تفعيل'}</button><button class="filter danger" onclick="delCoupon(${c.id})">حذف</button></div></article>`).join('')||'<p>لا توجد كوبونات بعد.</p>'}`}
async function editCoupon(id){const c=(data.coupons||[]).find(x=>x.id===id);if(!c)return;const code=prompt('كود التخفيض',c.code);if(code===null)return;const type=prompt('النوع: percent أو fixed',c.type);if(type===null)return;const value=prompt('قيمة التخفيض',c.value);if(value===null)return;const minOrder=prompt('الحد الأدنى للطلب (0 بلا حد)',c.minOrder||0);if(minOrder===null)return;const maxDiscount=prompt('أقصى خصم (0 بلا سقف)',c.maxDiscount||0);if(maxDiscount===null)return;const usageLimit=prompt('عدد الاستعمالات (0 بلا حد)',c.usageLimit||0);if(usageLimit===null)return;const expiresAt=prompt('تاريخ الانتهاء YYYY-MM-DD أو فارغ',c.expiresAt||'');if(expiresAt===null)return;const r=await fetch('/api/admin/coupons/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,type,value,minOrder,maxDiscount,usageLimit,expiresAt})});if(!r.ok)return alert((await r.json()).error||'تعذر تعديل الكوبون');await refresh()}
async function toggleCoupon(id,active){const r=await fetch('/api/admin/coupons/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({active})});if(!r.ok)return alert((await r.json()).error);await refresh()}
async function delCoupon(id){if(!confirm('حذف هذا الكوبون نهائياً؟'))return;const r=await fetch('/api/admin/coupons/'+id,{method:'DELETE'});if(!r.ok)return alert((await r.json()).error);await refresh()}

function registrationsView(){return `<h2>طلبات التسجيل (${(data.registrations||[]).length})</h2>${(data.registrations||[]).map(x=>`<article class="course adminItem"><b>${esc(x.name)}</b><p>${esc(x.phone)} · ${esc(x.course)}</p><label>الحالة <select class="statusSelect" onchange="registrationStatus(${x.id},this.value)">${['جديد','تم التواصل','مؤكد','ملغي'].map(v=>`<option ${x.status===v?'selected':''}>${v}</option>`).join('')}</select></label><br><small>${new Date(x.createdAt).toLocaleString('ar-DZ')}</small></article>`).join('')||'<p>لا توجد تسجيلات بعد.</p>'}`}
function reviewsView(){const rows=Object.entries(data.reviews||{}).flatMap(([pid,list])=>(list||[]).map((r,i)=>({pid,i,...r})));return `<h2>تقييمات الزبائن (${rows.length})</h2><p class="adminHint">يمكنك مراجعة التعليقات وحذف التقييمات غير المناسبة.</p>${rows.map(r=>{const p=data.products.find(x=>x.id===Number(r.pid));return `<article class="reviewAdminCard"><b>${esc(p?.name||'منتج محذوف')}</b><p>${'★'.repeat(Number(r.rating)||0)} · ${esc(r.comment||'بدون تعليق')}</p><small>${new Date(r.createdAt).toLocaleString('ar-DZ')}</small><br><button class="filter danger" onclick="deleteReview(${r.pid},${r.i})">حذف التقييم</button></article>`}).join('')||'<p>لا توجد تقييمات بعد.</p>'}`}
function downloadFile(name,content,type){const blob=new Blob([content],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();URL.revokeObjectURL(url)}
function exportBackup(){downloadFile('fatima-zohra-backup-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(data,null,2),'application/json')}
function exportOrdersCSV(){const rows=[['رقم الطلب','الزبون','الهاتف','العنوان','المجموع','الحالة','التاريخ'],...(data.orders||[]).map(o=>[o.id,o.customer,o.phone,o.address,o.total,o.status,o.createdAt])];const csv='\ufeff'+rows.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');downloadFile('fatima-zohra-orders.csv',csv,'text/csv;charset=utf-8')}
async function registrationStatus(id,status){const r=await fetch('/api/admin/registrations/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status})});if(!r.ok)alert((await r.json()).error||'تعذر تحديث الحالة');await refresh()}
async function deleteReview(pid,index){if(!confirm('حذف هذا التقييم؟'))return;const r=await fetch('/api/admin/reviews/'+pid+'/'+index,{method:'DELETE'});if(!r.ok)return alert((await r.json()).error||'تعذر الحذف');await refresh()}
function render(){let c=active==='dashboard'?dashboard():active==='orders'?`<h2>الطلبيات (${data.orders.length})</h2>${data.orders.map(orderCard).join('')||'<p>لا توجد طلبيات بعد.</p>'}`:active==='products'?productsView():active==='expenses'?expensesView():active==='courses'?coursesView():active==='reviews'?reviewsView():active==='coupons'?couponsView():registrationsView();$('#panel').innerHTML=`<h1>لوحة إدارة Fatima Zohra</h1>${nav()}<div id="adminContent">${c}</div>`;bindForms();if(active==='products'){renderBarcodes();const q=$('#productFilter');if(q)q.oninput=()=>filterProducts(q.value);const b=$('#barcodeLookup');if(b){b.onkeydown=e=>{if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();lookupBarcode()}};b.autocomplete='off'}}}

async function uploadProductImage(input,urlField,previewId){
 const file=input.files&&input.files[0];if(!file)return;
 const form=input.closest('form');if(form)form.dataset.uploading='1';
 if(!/^image\/(jpeg|png|webp)$/.test(file.type)){alert('اختاري صورة JPG أو PNG أو WEBP');input.value='';if(form)form.dataset.uploading='0';return}
 if(file.size>5*1024*1024){alert('حجم الصورة يجب ألا يتجاوز 5MB');input.value='';if(form)form.dataset.uploading='0';return}
 try{
  const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file)});
  const r=await fetch('/api/admin/upload-image',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({mime:file.type,data})});
  let result={};try{result=await r.json()}catch(_){}if(!r.ok)throw new Error(result.error||('تعذر رفع الصورة (HTTP '+r.status+')'));
  const field=document.getElementById(urlField);if(field)field.value=result.url;
  const preview=document.getElementById(previewId);if(preview){preview.src=result.url;preview.hidden=false}
 }catch(e){alert(e.message||'تعذر رفع الصورة')}
 finally{if(form)form.dataset.uploading='0'}
}
async function uploadExistingProductImage(id,input){
 const file=input.files&&input.files[0];if(!file)return;
 const p=data.products.find(x=>x.id===id);if(!p)return;
 try{
  const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file)});
  const r=await fetch('/api/admin/upload-image',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({mime:file.type,data:dataUrl})});
  const d=await r.json();if(!r.ok)throw new Error(d.error||'تعذر رفع الصورة');
  const save=await fetch('/api/admin/products/'+id,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({image:d.url})});
  const result=await save.json();if(!save.ok)throw new Error(result.error||'تعذر ربط الصورة بالمنتج');
  await refresh();alert('تم تحديث صورة المنتج وظهورها في المتجر');
 }catch(e){alert(e.message||'تعذر رفع الصورة')}
}
function bindForms(){
 const productForm=$('#addProduct');
 if(productForm)productForm.onsubmit=async e=>{
  e.preventDefault();
  const form=productForm;
  const button=form.querySelector('button[type="submit"],button:not([type])');
  if(form.dataset.uploading==="1"){alert('استني حتى يكمل رفع صورة المنتج.');return}
  const payload=Object.fromEntries(new FormData(form));
  payload.name=String(payload.name||'').trim();
  payload.category=String(payload.category||'').trim();
  payload.price=String(payload.price??'').trim();
  payload.barcode=normalizeBarcode(payload.barcode);
  if(!payload.name||!payload.category||payload.price===''||!Number.isFinite(Number(payload.price))||Number(payload.price)<0){alert('اكتبي اسم المنتج والصنف وسعر البيع بشكل صحيح.');return}
  if(payload.stock===''||payload.stock===undefined)payload.stock='0';
  if(payload.costPrice==='')payload.costPrice='0';
  if(!Number.isInteger(Number(payload.stock))||Number(payload.stock)<0){alert('أدخلي كمية مخزون صحيحة (0 أو أكثر).');return}
  if(!Number.isFinite(Number(payload.costPrice))||Number(payload.costPrice)<0){alert('أدخلي سعر شراء صحيح (0 أو أكثر).');return}
  if(!String(payload.image||'').trim())payload.image='';
  if(!payload.barcode)payload.barcode=makeEAN13();
  if(button){button.disabled=true;button.textContent='جارٍ حفظ المنتج...'}
  try{
   const r=await fetch('/api/admin/products',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   let result={};try{result=await r.json()}catch(_){}
   if(!r.ok)throw new Error(result.error||('فشل حفظ المنتج (HTTP '+r.status+').'));
   const saved=await refresh();
   if(!saved)throw new Error('تم إرسال المنتج لكن تعذر تحديث قائمة المنتجات. حدّثي الصفحة وتحققي من القائمة.');
   alert('تم حفظ المنتج بنجاح وظهر في قائمة المنتجات.');
  }catch(err){alert(err.message||'تعذر حفظ المنتج. تأكدي من اتصال الخادم ثم راجعي نافذة تشغيله.')}
  finally{if(button){button.disabled=false;button.textContent='حفظ المنتج والباركود'}}
 };
 const expenseForm=$('#addExpense');
 if(expenseForm)expenseForm.onsubmit=async e=>{e.preventDefault();const r=await fetch('/api/admin/expenses',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(expenseForm)))});if(!r.ok)return alert((await r.json()).error||'تعذر حفظ المصروف');await refresh()};
 const courseForm=$('#addCourse');
 if(courseForm)courseForm.onsubmit=async e=>{e.preventDefault();const r=await fetch('/api/admin/courses',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(courseForm)))});if(!r.ok)return alert((await r.json()).error||'تعذر حفظ التكوين');await refresh()};
 const couponForm=$('#addCoupon');
 if(couponForm)couponForm.onsubmit=async e=>{e.preventDefault();const payload=Object.fromEntries(new FormData(couponForm));payload.active=couponForm.elements.active.checked;const r=await fetch('/api/admin/coupons',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});if(!r.ok)return alert((await r.json()).error||'تعذر إنشاء الكوبون');await refresh()};
}
async function status(id,status){const r=await fetch('/api/admin/orders/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status})});if(!r.ok)alert((await r.json()).error||'تعذر تحديث الطلب');await refresh()}
async function editProduct(id){let p=data.products.find(x=>x.id===id);let name=prompt('اسم المنتج',p.name);if(name===null)return;let barcode=prompt('Barcode',p.barcode||'');if(barcode===null)return;let price=prompt('سعر البيع بالدينار (يدوي)',p.price);if(price===null)return;let costPrice=prompt('سعر الشراء بالدينار',p.costPrice||0);if(costPrice===null)return;let stock=prompt('الكمية في المخزون',p.stock);if(stock===null)return;let category=prompt('الصنف',p.category);if(category===null)return;let description=prompt('الوصف',p.description||'');if(description===null)return;let image=prompt('رابط الصورة',p.image||'');if(image===null)return;let sku=prompt('SKU',p.sku||'');if(sku===null)return;let supplier=prompt('المورد',p.supplier||'');if(supplier===null)return;let r=await fetch('/api/admin/products/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,barcode,price,costPrice,stock,category,description,image,sku,supplier})});if(!r.ok)return alert((await r.json()).error);await refresh()}
async function toggleProduct(id,active){const r=await fetch('/api/admin/products/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({active})});if(!r.ok)alert((await r.json()).error||'تعذر تحديث المنتج');await refresh()}
async function delProduct(id){if(confirm('حذف المنتج نهائياً؟')){const r=await fetch('/api/admin/products/'+id,{method:'DELETE'});if(!r.ok)return alert((await r.json()).error||'تعذر الحذف');await refresh()}}
async function delCourse(id){if(confirm('حذف التكوين؟')){await fetch('/api/admin/courses/'+id,{method:'DELETE'});await refresh()}}
async function delExpense(id){if(confirm('حذف المصروف؟')){await fetch('/api/admin/expenses/'+id,{method:'DELETE'});await refresh()}}
async function logout(){try{await fetch('/api/admin/logout',{method:'POST',credentials:'same-origin',cache:'no-store'});}finally{location.reload()}}init();
