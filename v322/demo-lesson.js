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
      arabic: "تعالى نبدأ من حاجة انت عارفها. لو كتبت رقم تليفونك على ورقة، بتحطه فى مكان محدد، وللمكان ده اسم زى «تليفون». الكمبيوتر بيعمل نفس الحاجة: بيحجز مكان فى الذاكرة، ويديه اسم، وتحط فيه قيمة. ليه محتاجين الاسم؟ عشان انت مش هتفتكر عنوان المكان فى الذاكرة، بتفتكر الاسم بس. عشان كده لو غيّرت القيمة، الاسم يفضل هو هو ويوصلك للقيمة الجديدة. وده اللى بيخليه variable: القيمة متغيرة، والاسم ثابت.",
      example: "int age = 20;      // 1) حجزنا مكان اسمه age وحطينا 20\ncout << age;      // 2) بيطبع 20\nage = 21;         // 3) نفس المكان، القيمة اتغيرت\ncout << age;      // 4) بيطبع 21",
      exampleAr: "شوف الترتيب: كل سطر لوحده، والقيمة بتتغير من غير ما الاسم يتغير."
    },
    {
      line: { x: 0.05417, y: 0.2188, w: 0.89167, h: 0.09878 },
      term: "Data type",
      english: "A data type specifies what kind of values a variable can hold, how much memory it needs, and what operations are allowed on it.",
      arabic: "بقى عندنا مكان ليه اسم. السؤال اللى بعدها: الكمبيوتر يحجز منه قد إيه؟ لو قلت له «حط رقم» مش هيعرف ده رقم صغير ولا كبير ولا فيه فاصلة. عشان كده لازم تقول له النوع. النوع بيحدد تلات حاجات: شكل القيمة (رقم صحيح ولا فيه فاصلة ولا حرف)، وحجم المكان فى الذاكرة، والعمليات اللى تنفع عليها. لو النوع غلط، الكمبيوتر يحجز مساحة غلط، وده بيعمل أخطاء بتعدى من غير ما تحس.",
      example: "int    age   = 20;    // 1) رقم صحيح، 4 بايت\ndouble price = 12.5;  // 2) رقم بفاصلة، 8 بايت\nchar   grade = 'A';   // 3) حرف واحد، 1 بايت\nbool   ok    = true;  // 4) صح أو غلط",
      exampleAr: "كل سطر بيقول النوع وحجمه، وكده الكمبيوتر عارف يحجز قد إيه قبل ما تشتغل."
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
