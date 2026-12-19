/* إعدادات Firebase الخاصة بمشروع utastimer */
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyCpo3yfJ636XyxIojf3I6bcDW4rHPS6OzM",
  authDomain: "utastimer.firebaseapp.com",
  projectId: "utastimer",
  storageBucket: "utastimer.firebasestorage.app",
  messagingSenderId: "55930134594",
  appId: "1:55930134594:web:55aef9975d924bedafcddb"
};

/* عنوان دالة إدارة الحسابات وتغيير الرموز (Vercel).
   - إن كان الموقع على Vercel فتُستعمل الدالة تلقائيًا من نفس الموقع ويُتجاهل هذا العنوان.
   - إن كان الموقع على سيرفر آخر (مثل سيرفر الجامعة) تُستدعى الدالة على هذا العنوان، ويجب أن يُدرج عنوان موقعك
     في متغير ALLOWED_ORIGINS على Vercel (انظر docs/02-deployment-guide.md).
   - اجعله "" إن كان الموقع والدالة على نفس الخادم. */
window.STAFF_API_BASE = "https://utastimeradministrator.vercel.app";
