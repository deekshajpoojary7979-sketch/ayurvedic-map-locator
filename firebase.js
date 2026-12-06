import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCgKAX3UhL8YWWAI8JrnYX7kNL635SJ7JE",
  authDomain: "ayurveda-locator-2026.firebaseapp.com",
  projectId: "ayurveda-locator-2026",
  storageBucket: "ayurveda-locator-2026.firebasestorage.app",
  messagingSenderId: "220023186458",
  appId: "1:220023186458:web:3cf001995ae2e3f82fdda3"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);