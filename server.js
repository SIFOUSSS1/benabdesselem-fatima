require("dotenv").config();
const express = require("express");
const session = require("express-session");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const app = express();
// Enzonic and other managed hosts terminate HTTPS at a reverse proxy.
// Trust the proxy so express-session can set Secure cookies correctly.
app.set("trust proxy", 1);
const normalizePhone = value => {
 let digits = String(value || "").replace(/\D/g, "");
 // Accept Algerian numbers entered as 07..., +2137..., or 002137...
 if (digits.startsWith("00213")) digits = "0" + digits.slice(5);
 else if (digits.startsWith("213")) digits = "0" + digits.slice(3);
 return digits;
};
const PORT = process.env.PORT || 3000;
if (process.env.NODE_ENV === "production" && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32 || !process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD === "ChangeMe123!")) throw new Error("Production requires a SESSION_SECRET of at least 32 characters and unique ADMIN_USERNAME/ADMIN_PASSWORD values.");
const DATA_DIR = path.join(__dirname, "data");
const DB = process.env.STORE_FILE || path.join(DATA_DIR, "store.json");

// Some deployment importers omit nested data folders. Restore the bundled seed
// file when possible; otherwise create a valid empty database instead of crashing.
const ensureStoreFile = () => {
 try {
  if (fs.existsSync(DB)) return;
  fs.mkdirSync(path.dirname(DB), { recursive: true });
  const bundledSeed = path.join(__dirname, "store.json");
  if (bundledSeed !== DB && fs.existsSync(bundledSeed)) {
   fs.copyFileSync(bundledSeed, DB);
   console.warn("Store database restored from bundled root-level store.json");
   return;
  }
  const initial = { products: [], courses: [], orders: [], registrations: [], expenses: [], coupons: [], reviews: {} };
  fs.writeFileSync(DB, JSON.stringify(initial, null, 2), "utf8");
  console.warn("Store database was missing; created an empty database. Restore your backed-up data/store.json to recover existing products and orders.");
 } catch (err) {
  console.error("Could not initialize store database at", DB, err);
  throw err;
 }
};
ensureStoreFile();
const read = () => {
 const d = JSON.parse(fs.readFileSync(DB, "utf8"));
 for (const key of ["products","courses","orders","registrations","expenses"]) if (!Array.isArray(d[key])) d[key] = [];
 if (!Array.isArray(d.coupons)) d.coupons = [
  {id:1,code:"PINK10",type:"percent",value:10,minOrder:0,maxDiscount:0,usageLimit:0,usageCount:0,expiresAt:"",active:true},
  {id:2,code:"WELCOME5",type:"percent",value:5,minOrder:0,maxDiscount:0,usageLimit:0,usageCount:0,expiresAt:"",active:true}
 ];
 if (!d.reviews || typeof d.reviews !== "object") d.reviews = {};
 return d;
};
const write = d => {
 const temp = DB + ".tmp";
 const content = JSON.stringify(d, null, 2);
 fs.writeFileSync(temp, content, "utf8");
 try {
  fs.renameSync(temp, DB);
 } catch (err) {
  // Windows can refuse replacing an existing destination in some environments.
  if (process.platform !== "win32") throw err;
  fs.writeFileSync(DB, content, "utf8");
  try { fs.unlinkSync(temp); } catch (_) {}
 }
};
const normalizeCoupon = value => String(value || "").trim().toUpperCase().replace(/\s+/g, "");
const normalizeBarcode = value => String(value || "").trim().replace(/\s+/g, "").toUpperCase();
const makeProductBarcode = products => {
 const used = new Set(products.map(p => normalizeBarcode(p.barcode)).filter(Boolean));
 for (let attempt = 0; attempt < 1000; attempt++) {
  const base = "200" + Array.from({length:9}, () => Math.floor(Math.random()*10)).join("");
  let sum = 0;
  for (let i=0; i<12; i++) sum += Number(base[i]) * (i % 2 ? 3 : 1);
  const code = base + ((10 - sum % 10) % 10);
  if (!used.has(code)) return code;
 }
 throw new Error("Unable to generate unique product barcode");
};
// Give older products a unique EAN-13 code once, without changing their stock or prices.
const migrateProductBarcodes = () => {
 const d = read();
 let changed = false;
 for (const product of d.products) {
  if (!normalizeBarcode(product.barcode)) {
   product.barcode = makeProductBarcode(d.products);
   changed = true;
  }
 }
 if (changed) write(d);
};
migrateProductBarcodes();
const couponStatus = (coupon, subtotal) => {
 if (!coupon || !coupon.active) return "كود التخفيض غير صالح أو غير مفعل";
 if (coupon.expiresAt && new Date(coupon.expiresAt + "T23:59:59") < new Date()) return "انتهت صلاحية هذا الكوبون";
 if (Number(coupon.usageLimit) > 0 && Number(coupon.usageCount || 0) >= Number(coupon.usageLimit)) return "تم استعمال هذا الكوبون للحد الأقصى";
 if (subtotal < Number(coupon.minOrder || 0)) return `الحد الأدنى للطلب هو ${Number(coupon.minOrder).toLocaleString("fr-DZ")} دج`;
 return "";
};
const calculateDiscount = (coupon, subtotal) => {
 let discount = coupon.type === "fixed" ? Number(coupon.value) : Math.round(subtotal * Number(coupon.value) / 100);
 if (Number(coupon.maxDiscount) > 0) discount = Math.min(discount, Number(coupon.maxDiscount));
 return Math.max(0, Math.min(Math.round(discount), subtotal));
};
app.disable("x-powered-by");
app.use((req,res,next)=>{res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Referrer-Policy","strict-origin-when-cross-origin");res.setHeader("X-Frame-Options","SAMEORIGIN");next();});
app.use(express.json({limit:"10mb"}));
app.use(express.urlencoded({extended:true}));
app.use(session({
 name: "fz.admin.sid",
 secret:process.env.SESSION_SECRET || "dev-secret-change-me",
 resave:false,
 saveUninitialized:false,
 proxy:true,
 rolling:true,
 cookie:{httpOnly:true,sameSite:"lax",secure:"auto",maxAge:8*60*60*1000,path:"/"}
}));
// Prevent stale admin/store scripts and stale product lists after updates.
app.use((req,res,next)=>{
 if(req.path==="/admin.html" || req.path==="/" || /\.(?:js|css)$/.test(req.path) || req.path.startsWith("/api/"))
  res.setHeader("Cache-Control","no-store, no-cache, must-revalidate, private");
 next();
});
app.use(express.static(path.join(__dirname,"public")));
const admin = (req,res,next) => req.session.admin ? next() : res.status(401).json({error:"Connexion administrateur requise"});
app.get("/api/store",(req,res)=>{res.setHeader("Cache-Control","no-store, no-cache, must-revalidate, private");const d=read();res.json({products:d.products.filter(x=>x.active),courses:d.courses.filter(x=>x.active),phone:process.env.STORE_PHONE||"0797992393"});});
app.post("/api/orders",(req,res)=>{
 const {customer,phone,address,items,note}=req.body;
 const customerKey=String(req.body.customerKey||"");
 if(!/^[a-f0-9-]{36}$/i.test(customerKey)) return res.status(400).json({error:"تعذر ربط الطلب بهذا الجهاز. حدّثي الصفحة وحاولي مجدداً."});
 if(!customer||!phone||!address||!Array.isArray(items)||!items.length) return res.status(400).json({error:"يرجى إكمال معلومات الطلب"});
 const d=read();
 const quantities=new Map();
 for(const item of items){const id=Number(item.id),qty=Number(item.quantity);if(!Number.isInteger(id)||!Number.isInteger(qty)||qty<1||qty>99)return res.status(400).json({error:"بيانات كمية المنتجات غير صحيحة"});quantities.set(id,(quantities.get(id)||0)+qty);}
 const lines=[];
 for(const [id,quantity] of quantities){const product=d.products.find(x=>x.id===id&&x.active);if(!product)return res.status(400).json({error:"أحد المنتجات لم يعد متوفراً"});if(!Number.isFinite(Number(product.stock))||Number(product.stock)<quantity)return res.status(400).json({error:`الكمية غير متوفرة للمنتج: ${product.name}`});lines.push({id:product.id,name:product.name,price:Number(product.price),costPrice:Number(product.costPrice)||0,quantity});}
 if(!lines.length)return res.status(400).json({error:"المنتجات المختارة غير متوفرة"});
 const subtotal=lines.reduce((s,x)=>s+x.price*x.quantity,0);
 const couponCode=normalizeCoupon(req.body.coupon);
 const selectedCoupon=couponCode ? d.coupons.find(x=>normalizeCoupon(x.code)===couponCode) : null;
 if (couponCode) { const problem=couponStatus(selectedCoupon,subtotal); if(problem) return res.status(400).json({error:problem}); }
 const discount=selectedCoupon ? calculateDiscount(selectedCoupon,subtotal) : 0;
 const total=subtotal-discount;
 let orderId=Date.now();while(d.orders.some(o=>o.id===orderId))orderId++;const order={id:orderId,customerKeyHash:crypto.createHash("sha256").update(customerKey).digest("hex"),customer:String(customer).trim().slice(0,120),phone:String(phone).trim().slice(0,40),address:String(address).trim().slice(0,300),note:String(note||"").slice(0,500),items:lines,subtotal,discount,coupon:selectedCoupon?selectedCoupon.code:"",total,status:"جديد",stockRestored:false,createdAt:new Date().toISOString()};
 for(const line of lines){const product=d.products.find(p=>p.id===line.id);product.stock=Number(product.stock)-line.quantity;}
 if(selectedCoupon) selectedCoupon.usageCount=Number(selectedCoupon.usageCount||0)+1;
 d.orders.unshift(order);write(d);res.json({ok:true,orderId:order.id,total,subtotal,discount});
});
app.post("/api/coupons/validate",(req,res)=>{
 const d=read(),code=normalizeCoupon(req.body.code),subtotal=Number(req.body.subtotal);
 if(!code || !Number.isFinite(subtotal) || subtotal<0) return res.status(400).json({error:"أدخلي كوداً صحيحاً"});
 const coupon=d.coupons.find(x=>normalizeCoupon(x.code)===code),problem=couponStatus(coupon,subtotal);
 if(problem) return res.status(400).json({error:problem});
 const discount=calculateDiscount(coupon,subtotal);
 res.json({ok:true,code:coupon.code,discount,total:subtotal-discount,message:coupon.type==="percent"?`تم تفعيل خصم ${coupon.value}%`:`تم تفعيل تخفيض بقيمة ${Number(coupon.value).toLocaleString("fr-DZ")} دج`});
});
app.get("/api/reviews",(req,res)=>{const d=read();res.json(d.reviews||{});});
app.post("/api/reviews/:id",(req,res)=>{const d=read(),id=Number(req.params.id),rating=Number(req.body.rating);if(!d.products.some(p=>p.id===id))return res.status(404).json({error:"المنتج غير موجود"});if(!Number.isInteger(rating)||rating<1||rating>5)return res.status(400).json({error:"اختاري تقييماً من 1 إلى 5"});d.reviews=d.reviews||{};d.reviews[id]=d.reviews[id]||[];if(d.reviews[id].length>=100)return res.status(429).json({error:"وصل المنتج للحد الأقصى من التقييمات"});d.reviews[id].push({rating,comment:String(req.body.comment||"").slice(0,300),createdAt:new Date().toISOString()});write(d);res.json({ok:true,reviews:d.reviews[id]});});
app.delete("/api/admin/reviews/:productId/:index",admin,(req,res)=>{const d=read(),id=Number(req.params.productId),index=Number(req.params.index),list=(d.reviews||{})[id]||[];if(!Number.isInteger(index)||index<0||index>=list.length)return res.status(404).json({error:"التقييم غير موجود"});list.splice(index,1);d.reviews[id]=list;write(d);res.json({ok:true});});
app.patch("/api/admin/registrations/:id",admin,(req,res)=>{const d=read(),item=(d.registrations||[]).find(x=>x.id===Number(req.params.id));if(!item)return res.status(404).json({error:"طلب التسجيل غير موجود"});const allowed=["جديد","تم التواصل","مؤكد","ملغي"];if(!allowed.includes(req.body.status))return res.status(400).json({error:"حالة التسجيل غير صالحة"});item.status=req.body.status;write(d);res.json(item);});
app.get("/api/orders/mine",(req,res)=>{
 const customerKey=String(req.query.key||"");
 if(!/^[a-f0-9-]{36}$/i.test(customerKey)) return res.status(400).json({error:"تعذر التحقق من الجهاز"});
 const keyHash=crypto.createHash("sha256").update(customerKey).digest("hex");
 const d=read();
 const orders=(d.orders||[]).filter(o=>o.customerKeyHash===keyHash).map(o=>({
  id:o.id,status:o.status,total:o.total,subtotal:o.subtotal,discount:o.discount||0,
  coupon:o.coupon||"",createdAt:o.createdAt,
  items:(o.items||[]).map(i=>({name:i.name,quantity:i.quantity,price:i.price}))
 }));
 res.setHeader("Cache-Control","no-store");
 res.json({orders});
});
app.get("/api/orders/track",(req,res)=>{const d=read(),id=Number(req.query.id),phone=normalizePhone(req.query.phone);const o=d.orders.find(x=>x.id===id&&normalizePhone(x.phone)===phone);if(!o)return res.status(404).json({error:"لم يتم العثور على طلب مطابق"});res.json({id:o.id,status:o.status,total:o.total,createdAt:o.createdAt});});
app.post("/api/registrations",(req,res)=>{
 const {name,phone,course}=req.body;if(!name||!phone||!course)return res.status(400).json({error:"أكملي المعلومات من فضلك"});
 const d=read();if(!d.courses.some(c=>c.active&&c.title===course))return res.status(400).json({error:"التكوين المختار غير متاح حالياً"});d.registrations.unshift({id:Date.now(),name,phone,course,createdAt:new Date().toISOString(),status:"جديد"});write(d);res.json({ok:true});
});
const loginAttempts = new Map();
app.post("/api/admin/login",(req,res)=>{
 res.setHeader("Cache-Control","no-store, private");
 const ip=req.ip||req.socket.remoteAddress||"unknown",now=Date.now();
 const attempt=loginAttempts.get(ip)||{count:0,until:0};
 if(attempt.until>now)return res.status(429).json({error:"محاولات كثيرة. انتظري قليلاً ثم حاولي مجدداً."});
 const u=process.env.ADMIN_USERNAME||"admin",p=process.env.ADMIN_PASSWORD||"ChangeMe123!";
 if(req.body.username!==u||req.body.password!==p){
  attempt.count++; if(attempt.count>=8){attempt.count=0;attempt.until=now+10*60*1000;}
  loginAttempts.set(ip,attempt);
  return res.status(401).json({error:"اسم المستخدم أو كلمة المرور غير صحيحة"});
 }
 loginAttempts.delete(ip);
 // Regenerate the session on authentication to prevent session fixation.
 req.session.regenerate(err=>{
  if(err)return res.status(500).json({error:"تعذر إنشاء جلسة الدخول. حاولي مجدداً."});
  req.session.admin=true;
  req.session.save(saveErr=>{
   if(saveErr)return res.status(500).json({error:"تعذر حفظ جلسة الدخول. حاولي مجدداً."});
   res.setHeader("Cache-Control","no-store");
   res.json({ok:true});
  });
 });
});
app.post("/api/admin/logout",(req,res)=>{
 req.session.destroy(err=>{
  res.clearCookie("fz.admin.sid",{path:"/",httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV==="production"});
  if(err)return res.status(500).json({error:"تعذر تسجيل الخروج"});
  res.json({ok:true});
 });
});
app.get("/api/admin/me",(req,res)=>{res.setHeader("Cache-Control","no-store, private");res.json({loggedIn:!!req.session.admin})});
app.get("/api/admin/data",admin,(req,res)=>{res.setHeader("Cache-Control","no-store");const d=read();d.expenses=d.expenses||[];res.json(d)});
app.post("/api/admin/expenses",admin,(req,res)=>{const d=read(),x=req.body;if(!x.title||!Number.isFinite(Number(x.amount))||Number(x.amount)<=0)return res.status(400).json({error:"عنوان المصروف والمبلغ مطلوبان"});const item={id:Date.now(),title:String(x.title),category:x.category||"عام",amount:Number(x.amount),note:x.note||"",createdAt:new Date().toISOString()};d.expenses=d.expenses||[];d.expenses.unshift(item);write(d);res.json(item)});
app.delete("/api/admin/expenses/:id",admin,(req,res)=>{const d=read();d.expenses=(d.expenses||[]).filter(x=>x.id!==Number(req.params.id));write(d);res.json({ok:true})});

// Authenticated product image upload (camera/gallery on phones, file picker on desktop).
app.post("/api/admin/upload-image",admin,(req,res)=>{
 const mime=String(req.body.mime||"").toLowerCase();
 const allowed={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
 if(!allowed[mime])return res.status(400).json({error:"الصورة يجب أن تكون JPG أو PNG أو WEBP"});
 const raw=String(req.body.data||"");
 const match=raw.match(/^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
 if(!match)return res.status(400).json({error:"ملف الصورة غير صالح"});
 const buffer=Buffer.from(match[1],"base64");
 if(!buffer.length||buffer.length>5*1024*1024)return res.status(413).json({error:"حجم الصورة يجب ألا يتجاوز 5MB"});
 const dir=path.join(__dirname,"public","uploads");
 fs.mkdirSync(dir,{recursive:true});
 const filename="product-"+Date.now()+"-"+crypto.randomBytes(5).toString("hex")+"."+allowed[mime];
 fs.writeFileSync(path.join(dir,filename),buffer,{flag:"wx"});
 res.json({ok:true,url:"/uploads/"+filename});
});

app.post("/api/admin/products",admin,(req,res)=>{
 try {
  const d=read(),p=req.body||{};
  const name=String(p.name||"").trim();
  const price=Number(p.price);
  if(!name||p.price===""||p.price===undefined||!Number.isFinite(price)||price<0)
   return res.status(400).json({error:"أدخلي اسم المنتج وسعر بيع صحيح (0 أو أكثر)."});
  const stock=Number(p.stock ?? 0),costPrice=Number(p.costPrice ?? 0);
  if(!Number.isInteger(stock)||stock<0)return res.status(400).json({error:"كمية المخزون يجب أن تكون رقماً صحيحاً أكبر من أو يساوي صفر."});
  if(!Number.isFinite(costPrice)||costPrice<0)return res.status(400).json({error:"سعر الشراء غير صحيح."});
  const barcode=normalizeBarcode(p.barcode)||makeProductBarcode(d.products);
  if(d.products.some(x=>normalizeBarcode(x.barcode)===barcode))
   return res.status(409).json({error:"هذا الـ Barcode مسجل من قبل لمنتج آخر. امسحيه أو استعملي كوداً آخر."});
  const item={
   id:Date.now(),name,barcode,category:String(p.category||"عام").trim(),
   price,costPrice,description:String(p.description||""),
   image:String(p.image||""),stock,sku:String(p.sku||"").trim(),
   supplier:String(p.supplier||"").trim(),active:true
  };
  d.products.unshift(item);
  write(d);
  res.status(201).json({ok:true,product:item});
 } catch(err) {
  console.error("ADMIN_PRODUCT_CREATE_ERROR:",err);
  res.status(500).json({error:"تعذر حفظ المنتج في قاعدة البيانات. راجعي نافذة PowerShell لمعرفة سبب الخطأ."});
 }
});
app.patch("/api/admin/products/:id",admin,(req,res)=>{
 try {
  const d=read(),p=d.products.find(x=>x.id===Number(req.params.id));
  if(!p)return res.status(404).json({error:"المنتج غير موجود"});
  if(req.body.barcode!==undefined){
   const code=String(req.body.barcode||"").trim();
   if(code&&d.products.some(x=>x.id!==p.id&&normalizeBarcode(x.barcode)===normalizeBarcode(code)))
    return res.status(409).json({error:"هذا الـ Barcode مسجل لمنتج آخر"});
   req.body.barcode=normalizeBarcode(code);
  }
  if(req.body.price!==undefined && (!Number.isFinite(Number(req.body.price))||Number(req.body.price)<0))
   return res.status(400).json({error:"سعر البيع غير صحيح"});
  if(req.body.stock!==undefined && (!Number.isInteger(Number(req.body.stock))||Number(req.body.stock)<0))
   return res.status(400).json({error:"كمية المخزون يجب أن تكون رقماً صحيحاً أكبر من أو يساوي صفر."});
  if(req.body.costPrice!==undefined && (!Number.isFinite(Number(req.body.costPrice))||Number(req.body.costPrice)<0))
   return res.status(400).json({error:"سعر الشراء غير صحيح"});
  Object.assign(p,req.body);
  if(req.body.price!==undefined)p.price=Number(req.body.price);
  if(req.body.costPrice!==undefined)p.costPrice=Number(req.body.costPrice)||0;
  if(req.body.stock!==undefined)p.stock=Number(req.body.stock)||0;
  write(d);res.json({ok:true,product:p});
 } catch(err) {
  console.error("ADMIN_PRODUCT_UPDATE_ERROR:",err);
  res.status(500).json({error:"تعذر تحديث المنتج. راجعي نافذة تشغيل الخادم."});
 }
});
app.delete("/api/admin/products/:id",admin,(req,res)=>{const d=read();d.products=d.products.filter(x=>x.id!==Number(req.params.id));write(d);res.json({ok:true});});
app.patch("/api/admin/orders/:id",admin,(req,res)=>{const d=read(),o=d.orders.find(x=>x.id===Number(req.params.id));if(!o)return res.status(404).json({error:"غير موجود"});const next=req.body.status||o.status;if(!["جديد","تم التأكيد","قيد التحضير","تم الإرسال","مكتمل","ملغي"].includes(next))return res.status(400).json({error:"حالة الطلب غير صالحة"});if(next==="ملغي"&&!o.stockRestored){for(const line of o.items){const p=d.products.find(x=>x.id===line.id);if(p)p.stock=Number(p.stock||0)+Number(line.quantity||0);}o.stockRestored=true;}else if(o.status==="ملغي"&&next!=="ملغي"&&o.stockRestored){for(const line of o.items){const p=d.products.find(x=>x.id===line.id);if(p){if(Number(p.stock)<Number(line.quantity||0))return res.status(400).json({error:"المخزون الحالي لا يكفي لإعادة تفعيل الطلب"});p.stock=Number(p.stock)-Number(line.quantity||0);}}o.stockRestored=false;}o.status=next;write(d);res.json(o);});
app.post("/api/admin/coupons",admin,(req,res)=>{
 const d=read(),x=req.body,code=normalizeCoupon(x.code),type=x.type==="fixed"?"fixed":"percent",value=Number(x.value),minOrder=Number(x.minOrder||0),maxDiscount=Number(x.maxDiscount||0),usageLimit=Number(x.usageLimit||0);
 if(!/^[A-Z0-9_-]{3,24}$/.test(code))return res.status(400).json({error:"الكود يجب أن يحتوي 3 إلى 24 حرفاً أو رقماً"});
 if(x.expiresAt && !/^\d{4}-\d{2}-\d{2}$/.test(String(x.expiresAt)))return res.status(400).json({error:"تاريخ انتهاء الكوبون غير صالح"});
 if(d.coupons.some(c=>normalizeCoupon(c.code)===code))return res.status(409).json({error:"هذا الكود موجود من قبل"});
 if(!Number.isFinite(value)||value<=0||(type==="percent"&&value>100)||!Number.isFinite(minOrder)||minOrder<0||!Number.isFinite(maxDiscount)||maxDiscount<0||!Number.isInteger(usageLimit)||usageLimit<0)return res.status(400).json({error:"تحققي من قيمة التخفيض والحدود"});
 const item={id:Date.now(),code,type,value,minOrder,maxDiscount,usageLimit,usageCount:0,expiresAt:String(x.expiresAt||""),active:x.active!==false};d.coupons.unshift(item);write(d);res.json(item);
});
app.patch("/api/admin/coupons/:id",admin,(req,res)=>{
 const d=read(),c=d.coupons.find(x=>x.id===Number(req.params.id));if(!c)return res.status(404).json({error:"الكوبون غير موجود"});
 const x=req.body,code=x.code!==undefined?normalizeCoupon(x.code):c.code;
 if(!/^[A-Z0-9_-]{3,24}$/.test(code))return res.status(400).json({error:"صيغة الكود غير صالحة"});
 if(x.expiresAt && !/^\d{4}-\d{2}-\d{2}$/.test(String(x.expiresAt)))return res.status(400).json({error:"تاريخ انتهاء الكوبون غير صالح"});
 if(d.coupons.some(y=>y.id!==c.id&&normalizeCoupon(y.code)===code))return res.status(409).json({error:"هذا الكود موجود من قبل"});
 const type=x.type!==undefined?(x.type==="fixed"?"fixed":"percent"):c.type,value=x.value!==undefined?Number(x.value):c.value;
 if(!Number.isFinite(value)||value<=0||(type==="percent"&&value>100))return res.status(400).json({error:"قيمة التخفيض غير صالحة"});
 Object.assign(c,{code,type,value});for(const k of ["minOrder","maxDiscount","usageLimit"])if(x[k]!==undefined){const n=Number(x[k]);if(!Number.isFinite(n)||n<0||(k==="usageLimit"&&!Number.isInteger(n)))return res.status(400).json({error:"إحدى الحدود غير صالحة"});c[k]=n;}if(x.expiresAt!==undefined)c.expiresAt=String(x.expiresAt||"");if(x.active!==undefined)c.active=!!x.active;write(d);res.json(c);
});
app.delete("/api/admin/coupons/:id",admin,(req,res)=>{const d=read();d.coupons=d.coupons.filter(x=>x.id!==Number(req.params.id));write(d);res.json({ok:true});});
app.post("/api/admin/courses",admin,(req,res)=>{const d=read(),c=req.body;if(!c.title)return res.status(400).json({error:"عنوان التكوين مطلوب"});const item={id:Date.now(),title:c.title,level:c.level||"مبتدئات",price:Number(c.price)||0,duration:c.duration||"يحدد لاحقاً",description:c.description||"",active:true};d.courses.unshift(item);write(d);res.json(item);});
app.delete("/api/admin/courses/:id",admin,(req,res)=>{const d=read();d.courses=d.courses.filter(x=>x.id!==Number(req.params.id));write(d);res.json({ok:true});});
app.get("*",(req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));
app.listen(PORT, "0.0.0.0", () => console.log(`FATIMA ZOHRA BEAUTY STORE listening on port ${PORT}`));