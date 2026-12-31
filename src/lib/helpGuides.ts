/**
 * The "how to" guides on /admin/help and behind the "?" button.
 *
 * Written into the code (not stored in the database) so a guide changes in
 * the same commit as the feature it describes. Steps quote the buttons in
 * the words the screen uses (messages/ar.json and en.json), so when a
 * label changes, change it here too.
 */

export type HelpLocale = "ar" | "en";
type Text = Record<HelpLocale, string>;

export const HELP_GROUPS = ["selling", "products", "stock", "shop", "owner"] as const;
export type HelpGroup = (typeof HELP_GROUPS)[number];

export type HelpGuideSource = {
  id: string;
  group: HelpGroup;
  /** Only the owner (admin) can do this, so staff don't see the guide. */
  ownerOnly?: boolean;
  /** The page the "open the page" button goes to. */
  href?: string;
  title: Text;
  steps: Text[];
  tip?: Text;
  fix?: Text;
};

export type HelpGuide = {
  id: string;
  group: HelpGroup;
  ownerOnly: boolean;
  href: string | null;
  title: string;
  steps: string[];
  tip: string | null;
  fix: string | null;
};

const GUIDES: HelpGuideSource[] = [
  // ── Selling ──────────────────────────────────────────────────────────
  {
    id: "shift",
    group: "selling",
    href: "/pos",
    title: { ar: "بدء الشيفت وإنهاؤه", en: "Start and end a shift" },
    steps: [
      {
        ar: "افتح «بيع في المتجر». في الأعلى شريط أصفر: «لا يوجد شيفت مفتوح».",
        en: "Open “In-store sale”. At the top, a yellow strip says “No shift open”.",
      },
      {
        ar: "اضغط «بدء الشيفت» وعُدّ النقود في الدُرج. المبلغ مكتوب مسبقًا من آخر عدّ: صحّحه إن كان مختلفًا، ثم اضغط «بدء الشيفت».",
        en: "Press “Start shift” and count the cash in the drawer. The amount is filled in from the last count: correct it if it's different, then press “Start shift”.",
      },
      {
        ar: "يصبح الشريط أخضر وعليه رقم الشيفت واسمك. كل بيع وإرجاع ومصروف نقدي من الآن يُحسب على شيفتك.",
        en: "The strip turns green with the shift number and your name. Every sale, return and cash expense from now on counts in your shift.",
      },
      {
        ar: "في نهاية الشيفت اضغط «إنهاء الشيفت» وعُدّ النقود في الدُرج قبل أن ترى المبلغ المفروض.",
        en: "At the end of the shift, press “End shift” and count the cash in the drawer. You see the expected amount only after.",
      },
      {
        ar: "اكتب المبلغ المعدود واضغط «حفظ العدّ». يظهر إن كان الدُرج مطابقًا أو فيه نقص أو زيادة.",
        en: "Type the counted amount and press “Save count”. You see whether the drawer balances, or is short or over.",
      },
    ],
    tip: {
      ar: "شيفت واحد فقط يكون مفتوحًا في نفس الوقت. الموظف التالي يبدأ شيفته بعد أن ينهي الأول شيفته. يمكن البيع بدون شيفت مفتوح، لكن تقرير اليوم يُظهر تلك المبيعات.",
      en: "Only one shift is open at a time: the next person starts theirs after the first one ends. Sales still work with no shift open, but the day report flags them.",
    },
    fix: {
      ar: "نسيت إنهاء الشيفت، أو أخطأت في العدّ؟ المالك يستطيع إنهاء أي شيفت، ويضغط «إعادة العد» تحت الشيفت في «تقرير اليوم».",
      en: "Forgot to end a shift, or counted wrong? The owner can end any shift, and press “Count again” under it in the “Day report”.",
    },
  },
  {
    id: "withdraw",
    group: "selling",
    href: "/pos",
    title: { ar: "سحب نقود من الصندوق", en: "Take cash out of the drawer" },
    steps: [
      {
        ar: "والشيفت مفتوح، اضغط «سحب» على الشريط الأخضر في أعلى الشاشة.",
        en: "With the shift open, press “Withdraw” on the green strip at the top of the screen.",
      },
      {
        ar: "اكتب المبلغ، وفي الملاحظة من أخذه (مثلًا: أخذها مكرم)، ثم اضغط «تسجيل السحب».",
        en: "Type the amount, and in the note who took it (e.g. taken by the owner), then press “Record withdrawal”.",
      },
      {
        ar: "يُخصم المبلغ من النقود المفروضة في الشيفت، فيطابق العدّ في النهاية. لا يُحسب مصروفًا ولا يغيّر الربح.",
        en: "The amount comes off the cash the shift expects, so the count matches at the end. It isn't an expense and doesn't change profit.",
      },
    ],
    tip: {
      ar: "نقود صُرفت على المحل (غداء، مواصلات، أكياس) ← «المصاريف». نقود أخذها المالك ← «سحب». سجّل الاثنين قبل إنهاء الشيفت.",
      en: "Cash spent on the shop (lunch, transport, bags) → “Expenses”. Cash the owner takes → “Withdraw”. Record both before ending the shift.",
    },
    fix: {
      ar: "انتهى الشيفت ولم يُسجَّل السحب؟ المالك يفتح «تقرير اليوم» ويضغط «إضافة سحب» تحت ذلك الشيفت. سُجّل بالخطأ؟ المالك يحذفه من قائمة «سحب من الصندوق» في نفس الصفحة.",
      en: "The shift ended and the withdrawal wasn't recorded? The owner opens the “Day report” and presses “Add withdrawal” under that shift. Recorded by mistake? The owner deletes it from “Cash taken out” on the same page.",
    },
  },
  {
    id: "sale",
    group: "selling",
    href: "/pos",
    title: { ar: "تسجيل بيع في المحل", en: "Ring up a sale in the shop" },
    steps: [
      {
        ar: "افتح «بيع في المتجر» وامسح باركود القطعة، أو اضغط على المنتج في الشاشة واختر المقاس واللون.",
        en: "Open “In-store sale” and scan the item's barcode, or tap the product on screen and pick the size and colour.",
      },
      {
        ar: "غيّر الكمية بـ + و − في «البيع الحالي» إن احتجت.",
        en: "Change the quantity with + and − under “Current sale” if needed.",
      },
      {
        ar: "للخصم اختر نسبة تحت «الخصم»، أو اكتب نسبة في «نسبة أخرى»، أو مبلغًا بالشيكل في «أو مبلغ» (مثلًا 130 ليصبح مجموع 980 هو 850).",
        en: "For a discount, pick a percentage under “Discount”, type one in “Other %”, or an amount in shekels in “or amount” (e.g. 130 to bring 980 down to 850).",
      },
      {
        ar: "اختر «نقداً» أو «بطاقة». للنقد اختر المبلغ المستلم أو اكتبه، فيظهر الباقي.",
        en: "Choose “Cash” or “Card”. For cash, pick or type the amount received, and the change is shown.",
      },
      {
        ar: "اضغط «إتمام البيع»، ثم «طباعة الإيصال»، ثم «بيع جديد».",
        en: "Press “Complete sale”, then “Print receipt”, then “New sale”.",
      },
    ],
    tip: {
      ar: "المخزون على الموقع ينقص فورًا، فلا تُباع نفس القطعة أونلاين. الموظفون يعطون خصمًا حتى الحد الذي حدده المالك.",
      en: "Stock on the website goes down straight away, so the same piece can't be sold online. Staff can give a discount up to the limit the owner set.",
    },
    fix: {
      ar: "الماسح لا يقرأ؟ اكتب الرقم المطبوع تحت الباركود. يظهر «غير مربوط»؟ اربط الباركود أولًا (دليل «ربط باركود بقطعة»).",
      en: "The scanner doesn't read it? Type the number printed under the barcode. It says the barcode isn't linked? Link it first (see “Link a barcode to an item”).",
    },
  },
  {
    id: "return",
    group: "selling",
    href: "/pos/returns",
    title: { ar: "إرجاع أو تبديل", en: "A return or exchange" },
    steps: [
      {
        ar: "في شاشة البيع اضغط «المرتجعات».",
        en: "On the sale screen, press “Returns”.",
      },
      {
        ar: "امسح الباركود أسفل إيصال الزبون، أو اكتب رقم الإيصال، ثم «بحث».",
        en: "Scan the barcode at the bottom of the customer's receipt, or type the receipt number, then “Find”.",
      },
      {
        ar: "اختر عدد القطع المرجعة بـ «قطعة أكثر». ضع علامة على «تالفة» إذا كانت القطعة لا تُباع مرة أخرى.",
        en: "Choose how many pieces come back with “One more”. Tick “Damaged, don't restock” if a piece can't be sold again.",
      },
      {
        ar: "اختر طريقة الاسترداد: نقداً أو بطاقة، واكتب السبب إن أردت.",
        en: "Choose the refund method, cash or card, and add a reason if you like.",
      },
      {
        ar: "اضغط «تأكيد الإرجاع» وأعد للزبون المبلغ الظاهر. اطبع «الإيصال المحدّث» إن أراد.",
        en: "Press “Confirm return” and give the customer the amount shown. Press “Print updated receipt” if they want it.",
      },
      {
        ar: "للتبديل: بعد الإرجاع سجّل بيعًا جديدًا للقطعة البديلة.",
        en: "For an exchange: after the return, ring up a new sale for the replacement.",
      },
    ],
    tip: {
      ar: "يُعاد ما دفعه الزبون فعلًا بعد الخصم. القطع غير التالفة تعود للمخزون تلقائيًا. الموظفون يرجعون خلال المدة التي حددها المالك فقط.",
      en: "The refund is what the customer actually paid, after any discount. Pieces not marked damaged go back into stock by themselves. Staff can only return within the window the owner set.",
    },
    fix: {
      ar: "الإيصال لا يُقرأ؟ اكتب الرقم المطبوع تحت الباركود. طلب أونلاين؟ اكتب رقم الطلب المكوّن من 8 خانات.",
      en: "The receipt won't scan? Type the number under its barcode. An online order? Type its 8-character order number.",
    },
  },
  {
    id: "credit",
    group: "selling",
    href: "/admin/debts",
    title: { ar: "البيع بالدين وتسجيل الدفعات", en: "Selling on credit and recording payments" },
    steps: [
      {
        ar: "في شاشة البيع أضف القطع كالعادة، ثم اختر «دين» بدل «نقداً» أو «بطاقة».",
        en: "On the sale screen, add the items as usual, then choose “On credit” instead of cash or card.",
      },
      {
        ar: "اكتب اسم الزبون ورقم هاتفه (مطلوبان). إذا دفع جزءًا الآن اكتبه في «دفع الآن» واختر نقداً أو بطاقة.",
        en: "Enter the customer's name and phone (both required). If they pay part now, type it in “Paid now” and choose cash or card.",
      },
      {
        ar: "تأكد من «الباقي عليه» ثم اضغط «إتمام البيع». الإيصال يطبع المدفوع والباقي.",
        en: "Check “Still owed”, then press “Complete sale”. The receipt prints what was paid and what's owed.",
      },
      {
        ar: "عندما يرجع الزبون ليدفع: افتح «الديون»، ابحث باسمه أو هاتفه أو رقم الإيصال.",
        en: "When the customer comes back to pay: open “Debts” and search by name, phone or receipt number.",
      },
      {
        ar: "اكتب المبلغ الذي دفعه (أو اضغط «كل الباقي»)، اختر نقداً أو بطاقة، ثم «تسجيل الدفعة».",
        en: "Type what they paid (or press “All of it”), choose cash or card, then “Record payment”.",
      },
    ],
    tip: {
      ar: "النقود تُحسب في الشيفت عند استلامها فقط: الجزء المدفوع عند البيع، وكل دفعة لاحقة في شيفت من استلمها. إذا أرجع الزبون قطعة من بيع بالدين، تُخصم قيمتها من الدين أولًا.",
      en: "Cash counts in a shift only when it's received: the part paid at the sale, and each later payment in the shift of whoever took it. If the customer returns an item from a credit sale, its value comes off the debt first.",
    },
    fix: {
      ar: "زر «إتمام البيع» لا يعمل؟ الاسم أو رقم الهاتف ناقص، أو المبلغ المدفوع يغطي كل المجموع (اختر «نقداً» عندها).",
      en: "“Complete sale” won't press? The name or phone is missing, or the amount paid covers the whole total (choose cash then).",
    },
  },
  {
    id: "reprint",
    group: "selling",
    href: "/admin/orders?channel=in_store",
    title: { ar: "طباعة إيصال مرة أخرى", en: "Print a receipt again" },
    steps: [
      { ar: "افتح «الطلبات» واختر قناة البيع «المتجر».", en: "Open “Orders” and choose the “In-store” channel." },
      { ar: "افتح البيع المطلوب (حسب الوقت أو الإجمالي).", en: "Open the sale (find it by time or total)." },
      { ar: "اضغط «عرض الإيصال» ثم «طباعة».", en: "Press “View receipt”, then “Print”." },
    ],
    tip: {
      ar: "إذا تغيّر شيء على الطابعة وخرجت ورقة طويلة، اختر في نافذة الطباعة حجم الورق «80mm» أو «Receipt».",
      en: "If the printer feeds a long strip, set the paper size to “80mm” or “Receipt” in the print dialog.",
    },
  },
  {
    id: "dayReport",
    group: "selling",
    href: "/admin/day-report",
    title: { ar: "تقرير اليوم", en: "The day report" },
    steps: [
      { ar: "افتح «تقرير اليوم» من القائمة.", en: "Open “Day report” from the menu." },
      {
        ar: "في الأعلى: مبيعات المحل والخصومات والمرتجعات والصافي، ثم نقداً وبطاقة، ثم حسب الموظف.",
        en: "At the top: shop sales, discounts, refunds and net, then cash and card, then per staff member.",
      },
      {
        ar: "«الشيفتات والنقود» تعرض كل شيفت: النقود عند البدء، المبيعات النقدية، ما خرج من الدُرج، المفروض، المعدود والفرق.",
        en: "“Shifts and cash” lists each shift: opening cash, cash sales, cash out, expected, counted and the difference.",
      },
      { ar: "اضغط «طباعة» لنسخة ورقية.", en: "Press “Print” for a paper copy." },
    ],
    tip: {
      ar: "الموظفون يرون تقرير اليوم فقط. المالك يستطيع اختيار أي يوم.",
      en: "Staff see today only. The owner can pick any day.",
    },
  },
  {
    id: "onlineOrders",
    group: "selling",
    href: "/admin/orders",
    title: { ar: "تجهيز طلب أونلاين للتوصيل", en: "Prepare an online order for delivery" },
    steps: [
      {
        ar: "افتح «الطلبات». الطلبات الجديدة عليها علامة «جديد».",
        en: "Open “Orders”. New orders have a “New” badge.",
      },
      {
        ar: "افتح الطلب، اجمع القطع، واختر الحالة «قيد المعالجة» ثم «حفظ».",
        en: "Open the order, collect the pieces, set the status to “Processing” and press “Save”.",
      },
      {
        ar: "عند تسليمه لشركة التوصيل اختر «تم الشحن» (ورقم التتبع إن وُجد) ثم «حفظ».",
        en: "When it goes to the delivery company, set “Shipped” (and the tracking number, if any), then “Save”.",
      },
      {
        ar: "عند وصوله للزبون اختر «تم التسليم» ثم «حفظ».",
        en: "When the customer has it, set “Delivered”, then “Save”.",
      },
    ],
    tip: {
      ar: "الزبون يصله بريد عند الشحن والتسليم والإلغاء.",
      en: "The customer gets an email when it's shipped, delivered or cancelled.",
    },
    fix: {
      ar: "إلغاء طلب لا يعيد قطعه للمخزون: أضفها يدويًا من «المخزون» بسبب «أخرى…».",
      en: "Cancelling an order doesn't put its pieces back in stock: add them on “Inventory” with the reason “Other…”.",
    },
  },
  {
    id: "pickup",
    group: "selling",
    href: "/admin/orders",
    title: { ar: "طلبات الاستلام من المحل", en: "Pickup orders" },
    steps: [
      {
        ar: "في «الطلبات» اختر «استلام» لعرض طلبات الاستلام من المحل فقط.",
        en: "In “Orders”, choose “Pickup” to see only pickup orders.",
      },
      { ar: "افتح الطلب واجمع القطع وضعها جانبًا باسم الزبون.", en: "Open the order, collect the pieces and put them aside under the customer's name." },
      {
        ar: "اختر الحالة «جاهز للاستلام» ثم «حفظ».",
        en: "Set the status to “Ready for pickup”, then “Save”.",
      },
      {
        ar: "اضغط «واتساب: الطلب جاهز» لإرسال رسالة للزبون.",
        en: "Press “WhatsApp: order is ready” to message the customer.",
      },
      {
        ar: "عندما يدفع الزبون ويأخذ الطلب اختر «تم الاستلام» ثم «حفظ».",
        en: "When the customer pays and takes it, set “Collected”, then “Save”.",
      },
    ],
    tip: {
      ar: "نَعِد الزبون بأن الطلب جاهز خلال ساعتين تقريبًا، ونحفظه 48 ساعة.",
      en: "Customers are told it's usually ready within 2 hours and held for 48 hours.",
    },
    fix: {
      ar: "لم يأتِ الزبون؟ اختر «ملغى». القطع لا تعود للمخزون تلقائيًا: أضفها من «المخزون».",
      en: "The customer didn't come? Set “Cancelled”. The pieces don't go back into stock by themselves: add them on “Inventory”.",
    },
  },

  // ── Products ─────────────────────────────────────────────────────────
  {
    id: "addProduct",
    group: "products",
    ownerOnly: true,
    href: "/admin/products/new",
    title: { ar: "إضافة منتج جديد", en: "Add a new product" },
    steps: [
      { ar: "افتح «المنتجات» ثم «منتج جديد».", en: "Open “Products”, then “New product”." },
      {
        ar: "اكتب الاسم والوصف بالعربية والإنجليزية، واختر الماركة والفئة والسعر.",
        en: "Write the name and description in Arabic and English, and choose the brand, category and price.",
      },
      { ar: "أضف الصور (يمكن لاحقًا أيضًا).", en: "Add photos (you can also do this later)." },
      {
        ar: "في «المقاسات والألوان» أضف المقاسات بزر «مقاس» والألوان بزر «لون». يظهر سطر لكل مقاس ولون.",
        en: "Under “Sizes and colours”, add sizes with “Size” and colours with “Colour”. A row appears for each size and colour.",
      },
      {
        ar: "في كل سطر اكتب الكمية، وامسح الباركود. بعد كل مسح ينتقل المؤشر للسطر التالي.",
        en: "On each row, type the quantity and scan the barcode. After each scan the cursor moves to the next row.",
      },
      {
        ar: "اضغط «حفظ كمسودة» (لا يظهر على الموقع) أو «نشر المنتج».",
        en: "Press “Save as draft” (not shown on the website) or “Publish product”.",
      },
    ],
    tip: {
      ar: "لا حاجة لكتابة SKU: يُنشأ تلقائيًا. السعر المختلف لمقاس أو لون يُكتب في سطره فقط.",
      en: "No need to type a SKU: it's made automatically. A different price for one size or colour goes on its row only.",
    },
  },
  {
    id: "split",
    group: "products",
    href: "/admin/scan",
    title: { ar: "تقسيم المقاسات بالجوال", en: "Split sizes with the phone" },
    steps: [
      {
        ar: "على الجوال افتح «مسح بالكاميرا» ثم «تقسيم المقاسات» و«تشغيل الكاميرا».",
        en: "On the phone, open “Camera scan”, then “Split sizes” and “Start camera”.",
      },
      {
        ar: "امسح بطاقة قطعة. يظهر المنتج واللون.",
        en: "Scan an item's tag. The product and colour appear.",
      },
      {
        ar: "اختر «المقاس على البطاقة» (أو اكتبه)، ثم اكتب كم قطعة من هذا المقاس على الرف.",
        en: "Choose “Size on the tag” (or type it), then how many pieces of that size are on the rail.",
      },
      { ar: "اضغط «حفظ: مقاس … × …».", en: "Press “Save: size … × …”." },
      {
        ar: "كرّر لكل مقاس من نفس اللون، ثم اضغط «إنهاء هذا اللون».",
        en: "Repeat for each size of the same colour, then press “Finish this colour”.",
      },
    ],
    tip: {
      ar: "هذا للقطع التي جاءت من النظام القديم بمقاس واحد. بعد التقسيم يُعرف كل مقاس من بطاقته.",
      en: "This is for items from the old system that came in as one size. Afterwards, each size is known by its own tag.",
    },
    fix: {
      ar: "تظهر «هذه البطاقة مرتبطة بمقاس …»؟ هذا المقاس مقسوم مسبقًا: امسح بطاقة مقاس آخر.",
      en: "It says “This tag is already size …”? That size is already split: scan a tag of another size.",
    },
  },
  {
    id: "link",
    group: "products",
    href: "/admin/scan",
    title: { ar: "ربط باركود بقطعة", en: "Link a barcode to an item" },
    steps: [
      {
        ar: "افتح «مسح بالكاميرا» ثم «ربط باركود»، وامسح البطاقة.",
        en: "Open “Camera scan”, then “Link barcode”, and scan the tag.",
      },
      {
        ar: "اضغط «ربط … بقطعة» وابحث باسم المنتج.",
        en: "Press “Link … to an item” and search by product name.",
      },
      { ar: "اضغط على المقاس واللون الصحيحين، ثم «ربط».", en: "Tap the right size and colour, then “Link”." },
    ],
    tip: {
      ar: "على الكمبيوتر: في صفحة «الباركود» امسح البطاقة في خانة القطعة. Enter يحفظ وينتقل للسطر التالي.",
      en: "On the computer: on the “Barcodes” page, scan the tag into the item's field. Enter saves and moves to the next row.",
    },
    fix: {
      ar: "يظهر «مربوط مسبقًا»؟ الباركود على قطعة أخرى. ابحث عنه في صفحة «الباركود»: إن كان تحت «باركودات أخرى لهذه القطعة» اضغط × بجانبه، وإلا اضغط «إزالة». ثم اربطه بالقطعة الصحيحة.",
      en: "It says it's already linked? The barcode is on another item. Search for it on the “Barcodes” page: if it's under “Other barcodes for this item”, press × next to it, otherwise press “Remove”. Then link it to the right item.",
    },
  },
  {
    id: "photos",
    group: "products",
    ownerOnly: true,
    href: "/admin/products",
    title: { ar: "إضافة صور للمنتج", en: "Add photos to a product" },
    steps: [
      { ar: "افتح «المنتجات» ثم المنتج.", en: "Open “Products”, then the product." },
      {
        ar: "تحت «الصور» اختر لون الصورة ثم ارفعها.",
        en: "Under “Photos”, choose the photo's colour, then upload it.",
      },
      {
        ar: "لا توجد صورة؟ افتح «ابحث عن صور بالباركود» و«ابحث في صور Google». احفظ صورة جيدة وارفعها.",
        en: "No photo? Open “Find photos by barcode” and “Search Google Images”. Save a good photo and upload it.",
      },
      { ar: "اختر «اجعلها الرئيسية» للصورة التي تظهر أولًا.", en: "Choose “Make main” for the photo shown first." },
    ],
    tip: {
      ar: "فضّل صور موقع الماركة نفسها: صور المحلات الأخرى ملك لهم.",
      en: "Prefer the brand's own website: other shops' photos belong to them.",
    },
  },
  {
    id: "publish",
    group: "products",
    ownerOnly: true,
    href: "/admin/products",
    title: { ar: "نشر منتج على الموقع", en: "Publish a product online" },
    steps: [
      {
        ar: "في «المنتجات» ضع علامة على المنتجات واضغط «نشر».",
        en: "In “Products”, tick the products and press “Publish”.",
      },
      {
        ar: "أو افتح المنتج واختر الحالة «نشط» ثم «حفظ التغييرات».",
        en: "Or open the product, set the status to “Active”, then “Save changes”.",
      },
      {
        ar: "لإخفائه: «إعادة إلى مسودة» أو «أرشفة».",
        en: "To hide it: “Restore to draft” or “Archive”.",
      },
    ],
    tip: {
      ar: "أضف صورة قبل النشر. المسودة تُباع في المحل لكنها لا تظهر على الموقع.",
      en: "Add a photo before publishing. A draft can still be sold in the shop, but isn't shown online.",
    },
  },

  // ── Stock ────────────────────────────────────────────────────────────
  {
    id: "checkStock",
    group: "stock",
    href: "/admin/scan",
    title: { ar: "فحص المخزون بالجوال", en: "Check stock with the phone" },
    steps: [
      {
        ar: "افتح «مسح بالكاميرا» ثم «فحص المخزون» وامسح البطاقة.",
        en: "Open “Camera scan”, then “Check stock”, and scan the tag.",
      },
      {
        ar: "تظهر كل المقاسات والألوان مع الكمية والسعر.",
        en: "Every size and colour appears with its stock and price.",
      },
    ],
  },
  {
    id: "arrived",
    group: "stock",
    href: "/admin/inventory",
    title: { ar: "وصلت بضاعة", en: "New stock arrived" },
    steps: [
      {
        ar: "إذا سجّل المالك المشتريات من المورّد، فالكميات أُضيفت تلقائيًا ولا تحتاج شيئًا.",
        en: "If the owner recorded the purchase from the supplier, the quantities are already added: nothing to do.",
      },
      { ar: "وإلا افتح «المخزون» وابحث عن القطعة.", en: "Otherwise, open “Inventory” and find the item." },
      { ar: "اضغط + بعدد القطع التي وصلت.", en: "Press + once for each piece that arrived." },
      {
        ar: "اختر السبب «وصلت بضاعة» ثم «حفظ».",
        en: "Choose the reason “Stock arrived”, then “Save”.",
      },
    ],
    fix: {
      ar: "لا تفعل الاثنين: المشتريات وزر + معًا يضيفان القطع مرتين.",
      en: "Don't do both: a purchase and + together add the pieces twice.",
    },
  },
  {
    id: "personal",
    group: "stock",
    href: "/admin/inventory",
    title: { ar: "قطعة تالفة أو للاستخدام الشخصي", en: "A damaged piece, or one taken for personal use" },
    steps: [
      { ar: "افتح «المخزون» وابحث عن القطعة.", en: "Open “Inventory” and find the item." },
      { ar: "اضغط − مرة لكل قطعة.", en: "Press − once for each piece." },
      {
        ar: "اختر السبب «تالف»، أو «أخرى…» واكتب «استخدام شخصي».",
        en: "Choose the reason “Damaged”, or “Other…” and write “personal use”.",
      },
      { ar: "اضغط «حفظ».", en: "Press “Save”." },
    ],
    tip: {
      ar: "كل تعديل يُسجَّل مع السبب واسم الموظف.",
      en: "Every change is recorded with the reason and who made it.",
    },
  },
  {
    id: "count",
    group: "stock",
    href: "/admin/scan",
    title: { ar: "جرد المخزون بالجوال", en: "Count stock with the phone" },
    steps: [
      {
        ar: "افتح «مسح بالكاميرا» ثم «جرد» و«تشغيل الكاميرا».",
        en: "Open “Camera scan”, then “Stock count” and “Start camera”.",
      },
      {
        ar: "امسح كل قطعة مرة. كل مسح يضيف 1، ويمكن التصحيح بـ «قطعة أقل» و«قطعة أكثر».",
        en: "Scan every piece once. Each scan adds 1; fix mistakes with “One less” and “One more”.",
      },
      { ar: "عند الانتهاء اضغط «مراجعة وتطبيق».", en: "When you're done, press “Review and apply”." },
      {
        ar: "قارن «المعدود» مع «الموقع». تحت «لم تُمسح» ضع علامة على القطع غير الموجودة فعلًا فقط.",
        en: "Compare “Counted” with “Website”. Under “Not scanned”, tick only the items that really aren't there.",
      },
      { ar: "اضغط «تحديث المخزون».", en: "Press “Update stock”." },
    ],
    tip: {
      ar: "الجرد محفوظ على الجوال حتى تطبّقه، حتى لو أُغلقت الصفحة. المبيعات أثناء الجرد لا تضيع.",
      en: "The count is kept on the phone until you apply it, even if the page closes. Sales made during the count aren't lost.",
    },
  },

  // ── Shop ─────────────────────────────────────────────────────────────
  {
    id: "expense",
    group: "shop",
    href: "/admin/expenses",
    title: { ar: "تسجيل مصروف", en: "Record an expense" },
    steps: [
      { ar: "افتح «المصاريف».", en: "Open “Expenses”." },
      {
        ar: "اختر النوع (إيجار، كهرباء وماء، مواصلات، أكياس وتغليف…) واكتب المبلغ.",
        en: "Choose the type (rent, utilities, transport, bags and packaging…) and type the amount.",
      },
      {
        ar: "اختر طريقة الدفع، واكتب ملاحظة إن أردت، ثم «إضافة مصروف».",
        en: "Choose how it was paid, add a note if you like, then “Add expense”.",
      },
    ],
    tip: {
      ar: "المصروف النقدي يخرج من الدُرج، فيقلّ المبلغ المفروض عند إنهاء الشيفت.",
      en: "A cash expense comes out of the drawer, so the expected amount at the end of the shift is lower.",
    },
    fix: {
      ar: "الموظفون يسجّلون مصاريف اليوم فقط. لتاريخ آخر أو لحذف مصروف: اطلب من المالك.",
      en: "Staff can only record today's expenses. For another date, or to delete one, ask the owner.",
    },
  },

  // ── Owner only ───────────────────────────────────────────────────────
  {
    id: "purchase",
    group: "owner",
    ownerOnly: true,
    href: "/admin/purchases/new",
    title: { ar: "تسجيل مشتريات من مورّد", en: "Record a purchase from a supplier" },
    steps: [
      { ar: "افتح «المشتريات» ثم «مشتريات جديدة» واختر المورّد.", en: "Open “Purchases”, then “New purchase”, and choose the supplier." },
      {
        ar: "تحت «إضافة القطع» ابحث عن كل قطعة واكتب الكمية وتكلفة القطعة.",
        en: "Under “Add items”, find each item and type the quantity and unit cost.",
      },
      {
        ar: "اختر «المدفوع الآن»: كاملًا، دَين، أو جزء، وطريقة الدفع.",
        en: "Choose “Paid now”: in full, on credit, or part, and the payment method.",
      },
      { ar: "اضغط «حفظ المشتريات».", en: "Press “Save purchase”." },
    ],
    tip: {
      ar: "القطع تُضاف للمخزون وتُحدَّث تكلفتها. ما لم يُدفع يُضاف لما ندين به للمورّد.",
      en: "The pieces are added to stock and their cost is updated. What wasn't paid is added to what we owe the supplier.",
    },
    fix: {
      ar: "القطعة غير موجودة على الموقع؟ اضغط «إنشاء منتج جديد» (يفتح في نافذة جديدة)، ثم ابحث عنها مرة أخرى.",
      en: "The item isn't on the site yet? Press “Create a new product” (opens in a new tab), then search again.",
    },
  },
  {
    id: "suppliers",
    group: "owner",
    ownerOnly: true,
    href: "/admin/suppliers",
    title: { ar: "الموردون والمبالغ المستحقة", en: "Suppliers and what we owe" },
    steps: [
      {
        ar: "افتح «الموردون». عمود «المتبقي» يعرض ما ندين به لكل مورّد.",
        en: "Open “Suppliers”. The “Still owed” column shows what we owe each one.",
      },
      { ar: "مورّد جديد: «إضافة مورد».", en: "A new supplier: “Add supplier”." },
      {
        ar: "افتح المورّد لرؤية «كشف الحساب». لدفعة: اكتب المبلغ والطريقة ثم «تسجيل دفعة».",
        en: "Open a supplier to see the “Statement”. For a payment: type the amount and method, then “Record a payment”.",
      },
    ],
  },
  {
    id: "staff",
    group: "owner",
    ownerOnly: true,
    href: "/admin/staff",
    title: { ar: "إضافة موظف أو إزالته", en: "Add or remove a staff member" },
    steps: [
      { ar: "افتح «الموظفون».", en: "Open “Staff”." },
      {
        ar: "تحت «إضافة موظف» اكتب الاسم والبريد وكلمة مرور (8 أحرف على الأقل)، ثم «إضافة موظف».",
        en: "Under “Add a staff member”, type their name, email and a password (at least 8 characters), then “Add staff member”.",
      },
      {
        ar: "أعطِ الموظف البريد وكلمة المرور. كل موظف بحساب خاص، فيظهر اسمه على مبيعاته وشيفتاته.",
        en: "Give them the email and password. Each person has their own account, so their name shows on their sales and shifts.",
      },
      {
        ar: "لموظف ترك العمل: «إزالة الصلاحية». مبيعاته السابقة تبقى باسمه.",
        en: "For someone who has left: “Remove access”. Their past sales keep their name.",
      },
    ],
  },
  {
    id: "limits",
    group: "owner",
    ownerOnly: true,
    href: "/admin/staff",
    title: { ar: "حد الخصم ومدة الإرجاع", en: "Discount limit and return window" },
    steps: [
      { ar: "افتح «الموظفون».", en: "Open “Staff”." },
      {
        ar: "«الحد الأقصى لخصم الموظفين في المتجر»: اكتب النسبة ثم «حفظ».",
        en: "“Maximum staff discount at the counter”: type the percentage, then “Save”.",
      },
      {
        ar: "«مدة الإرجاع للموظفين»: اكتب عدد الأيام ثم «حفظ».",
        en: "“Return window for staff”: type the number of days, then “Save”.",
      },
    ],
    tip: {
      ar: "اجعل مدة الإرجاع مثل المكتوب على الإيصال (تبديل خلال 3 أيام). المالك لا يتقيّد بهذه الحدود.",
      en: "Keep the return window the same as the receipt says (exchange within 3 days). The owner isn't limited by these.",
    },
  },
  {
    id: "shopSettings",
    group: "owner",
    ownerOnly: true,
    href: "/admin/shop",
    title: { ar: "ملاحظة الإيصال وتفاصيل المحل", en: "Receipt note and shop details" },
    steps: [
      { ar: "افتح «المحل والاستلام».", en: "Open “Shop & pickup”." },
      {
        ar: "غيّر العنوان أو ساعات العمل أو رقم واتساب أو رابط الخريطة، أو أوقف الاستلام من المحل.",
        en: "Change the address, opening hours, WhatsApp number or map link, or turn pickup off.",
      },
      {
        ar: "«ملاحظة أسفل الفاتورة» تُطبع على كل إيصال. اتركها فارغة لعدم طباعة شيء.",
        en: "“Note at the bottom of receipts” is printed on every receipt. Leave it empty to print nothing.",
      },
      { ar: "اضغط «حفظ».", en: "Press “Save”." },
    ],
  },
  {
    id: "reports",
    group: "owner",
    ownerOnly: true,
    href: "/admin/reports",
    title: { ar: "التقارير اليومية والشهرية والسنوية", en: "Daily, monthly and yearly reports" },
    steps: [
      { ar: "افتح «التقارير» واختر يوم أو شهر أو سنة.", en: "Open “Reports” and choose day, month or year." },
      { ar: "تنقّل بـ «السابق» و«التالي».", en: "Move with “Previous” and “Next”." },
      {
        ar: "تظهر الإيرادات وتكلفة البضاعة المباعة والمصاريف وصافي الربح، والمستحق للموردين.",
        en: "You see revenue, cost of goods sold, expenses and net profit, plus what's owed to suppliers.",
      },
      { ar: "اضغط «طباعة» لنسخة ورقية.", en: "Press “Print” for a paper copy." },
    ],
    tip: {
      ar: "المشتريات لا تُحسب مصروفًا: تصبح مخزونًا، وتُحسب تكلفتها عندما تُباع.",
      en: "Purchases aren't counted as a cost: they become stock, and count when sold.",
    },
  },
];

export function localizeGuide(guide: HelpGuideSource, locale: string): HelpGuide {
  const lang: HelpLocale = locale === "ar" ? "ar" : "en";
  return {
    id: guide.id,
    group: guide.group,
    ownerOnly: guide.ownerOnly ?? false,
    href: guide.href ?? null,
    title: guide.title[lang],
    steps: guide.steps.map((step) => step[lang]),
    tip: guide.tip?.[lang] ?? null,
    fix: guide.fix?.[lang] ?? null,
  };
}

/** The guides this person may see, in their language. */
export function getHelpGuides(locale: string, isAdmin: boolean): HelpGuide[] {
  return GUIDES.filter((g) => isAdmin || !g.ownerOnly).map((g) => localizeGuide(g, locale));
}

export const HELP_GUIDE_IDS = GUIDES.map((g) => g.id);

/**
 * Which guides the "?" button offers on each page, by path (without the
 * locale). The longest matching prefix wins.
 */
const GUIDES_BY_PATH: [string, string[]][] = [
  ["/pos/returns", ["return"]],
  ["/pos", ["sale", "credit", "shift", "withdraw", "reprint"]],
  ["/admin/debts", ["credit"]],
  ["/admin/orders", ["onlineOrders", "pickup", "reprint"]],
  ["/admin/day-report", ["dayReport", "shift", "withdraw"]],
  ["/admin/inventory", ["arrived", "personal", "count"]],
  ["/admin/barcodes", ["link"]],
  ["/admin/scan", ["split", "link", "count", "checkStock"]],
  ["/admin/expenses", ["expense"]],
  ["/admin/products/new", ["addProduct"]],
  ["/admin/products", ["photos", "publish", "addProduct"]],
  ["/admin/purchases", ["purchase"]],
  ["/admin/suppliers", ["suppliers"]],
  ["/admin/staff", ["staff", "limits"]],
  ["/admin/shop", ["shopSettings"]],
  ["/admin/reports", ["reports"]],
  ["/admin", ["shift", "sale", "onlineOrders"]],
];

export function helpGuideIdsForPath(pathname: string): string[] {
  let best: [string, string[]] | null = null;
  for (const entry of GUIDES_BY_PATH) {
    const [prefix] = entry;
    const matches = pathname === prefix || pathname.startsWith(prefix + "/");
    if (matches && (!best || prefix.length > best[0].length)) best = entry;
  }
  return best ? best[1] : [];
}

export const HELP_PATHS = GUIDES_BY_PATH;
