/* فهمنى - الدرس الجاهز (وضع الديمو) - شغال من غير نت ومن غير مفتاح.
   لو عايز تغيّر محتواه، عدّل هنا بس: نفس الشكل (steps فيها term / english / arabic / example / exampleAr). */

window.DEMO_LESSON = {
  pageImage: "./demo-page.png",
  title: "أنواع البيانات فى C++",
  sourceLabel: "CF117 · Programming · Lecture 1 · صفحة 1",
  closing: "لو ثبت معاك: النوع بيقول للكمبيوتر يحجز قد إيه، والاسم بيوصلك للقيمة. جرّب انت: عايز تخزن درجة 87.5، هتختار أى نوع؟",
  sourceText:
    "CF117 - Programming (C++) - Lecture 1: Variables and Data Types\n\n" +
    "Variable: a named storage location in the computer's memory whose value can change while the program runs.\n" +
    "Data type: specifies what kind of values a variable can hold, how much memory it needs, and what operations are allowed on it.\n" +
    "int: stores a whole number (integer) with no decimal part; usually 4 bytes.\n" +
    "double: stores a floating-point number, i.e. a number with a decimal part; usually 8 bytes.\n" +
    "char: stores a single character such as one letter or one digit, written inside single quotes; 1 byte.\n" +
    "bool: stores only two values, true or false; used for conditions.\n" +
    "Declaration introduces a variable and its type. Initialization gives the variable its first value at the same time.",
  steps: [
    {
      line: { x: 0.05417, y: 0.13676, w: 0.89167, h: 0.06585 },
      term: "Variable",
      english: "A variable is a named storage location in the computer's memory whose value can change while the program runs.",
      arabic: "المتغير زى صندوق فى ذاكرة الكمبيوتر، وليه اسم. بتحط فيه قيمة، وتقدر تغيّرها وانت شغال. اللى بتتعامل بيه هو الاسم، مش العنوان اللى الصندوق قاعد فيه.",
      example: "int age = 20;\nage = 21;   // القيمة اتغيرت",
      exampleAr: "عشان كده اسمه variable: قيمته هى اللى متغيرة."
    },
    {
      line: { x: 0.05417, y: 0.2188, w: 0.89167, h: 0.09878 },
      term: "Data type",
      english: "A data type specifies what kind of values a variable can hold, how much memory it needs, and what operations are allowed on it.",
      arabic: "نوع البيانات هو اللى بيقول للكومبايلر: المتغير ده هيشيل أرقام ولا حروف ولا صح وغلط، وبياخد قد إيه من الذاكرة، وإيه اللى ينفع تعمله عليه. من غيره الكمبيوتر مش عارف يحجز قد إيه.",
      example: "int    // رقم صحيح\ndouble // رقم بفاصلة\nchar   // حرف واحد\nbool   // true / false",
      exampleAr: "كل نوع ليه حجمه فى الذاكرة وعملياته."
    },
    {
      line: { x: 0.05417, y: 0.33375, w: 0.89167, h: 0.06585 },
      term: "int",
      english: "int stores a whole number (integer) with no decimal part, and usually takes 4 bytes.",
      arabic: "int بيشيل رقم صحيح من غير فاصلة. لو حطيت فيه 3.7 هيقطع الجزء العشرى ويبقى 3، وده غلط بيعدى من غير ما تحس. فخليه للاعداد الصحيحة بس: عدد طلبة، سعر، سن.",
      example: "int students = 35;\nint price = 100;\n// int x = 3.7;   // هيبقى 3 - الجزء العشرى ضاع",
      exampleAr: "فيه كسور؟ يبقى مش int."
    },
    {
      line: { x: 0.05417, y: 0.41579, w: 0.89167, h: 0.06585 },
      term: "double",
      english: "double stores a floating-point number, that is a number with a decimal part, and usually takes 8 bytes.",
      arabic: "double للكسور. أى حاجة فيها فاصلة بتتخزن فيه: درجة، نسبة، مسافة، معدل. ودقته أعلى من float، فخليه هو الاختيار الافتراضى لما تحتار.",
      example: "double gpa = 3.65;\ndouble ratio = 0.75;\ndouble avg = (10 + 7) / 2.0;   // 8.5",
      exampleAr: "لو فى فاصلة فى الرقم، يبقى double."
    },
    {
      line: { x: 0.05417, y: 0.49782, w: 0.89167, h: 0.06585 },
      term: "char",
      english: "char stores a single character, such as one letter or one digit, written inside single quotes, and takes 1 byte.",
      arabic: "char بيشيل حرف واحد بس، بين علامتين تنصيص فردية. لو عايز كلمة كاملة، char مش هيكفى، محتاج string. ولو حطيت حرفين جواه، الكومبايلر هيشتكى.",
      example: "char grade = 'A';\nchar plus  = '+';\n// char name = 'Ali';   // غلط - أكتر من حرف",
      exampleAr: "حرف واحد = char، كلمة = string."
    },
    {
      line: { x: 0.05417, y: 0.57985, w: 0.89167, h: 0.03293 },
      term: "bool",
      english: "bool stores only two values, true or false, and is used for conditions.",
      arabic: "bool عنده احتمالين بس: صح أو غلط. هو اللى بيشغل الـ if والـ while، لأنهم بيسألوا سؤال جوابه أه أو لأ. وأى مقارنة، زى إن 5 أكبر من 3، بترجع bool.",
      example: "bool passed = true;\nbool isEven = (5 % 2 == 0);   // false",
      exampleAr: "أى شرط فى البرنامج آخره bool."
    },
    {
      line: { x: 0.05417, y: 0.62895, w: 0.89167, h: 0.06585 },
      term: "Declaration vs Initialization",
      english: "A declaration introduces a variable and its type. An initialization gives the variable its first value at the same time.",
      arabic: "التعريف إنك تقول للكومبايلر: عندى متغير اسمه كذا ونوعه كذا، وده بيحجز له مكان. والتهيئة إنك تديله أول قيمة فى نفس السطر. لو عرّفت من غير ما تهيّئ، المتغير جواه قيمة عشوائية، وده أشهر مصدر بجات للطلبة.",
      example: "int x;        // declaration\nx = 5;        // assignment بعدين\nint y = 5;    // declaration + initialization",
      exampleAr: "الأفضل من الأول: عرّف وهيّئ فى سطر واحد."
    }
  ]
};
