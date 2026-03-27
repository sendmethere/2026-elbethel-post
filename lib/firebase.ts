import { initializeApp, getApps } from "firebase/app";
import { getDatabase } from "firebase/database";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyASCpYCuUuAmNa7WG5AR0AJVQ4AZZU7teQ",
  authDomain: "praise-lyrics-quiz.firebaseapp.com",
  projectId: "praise-lyrics-quiz",
  storageBucket: "praise-lyrics-quiz.firebasestorage.app",
  messagingSenderId: "72112568487",
  appId: "1:72112568487:web:a4d33c920dc45015f30382",
  measurementId: "G-ZNN1WJVJW1",
  databaseURL:
    "https://praise-lyrics-quiz-default-rtdb.asia-southeast1.firebasedatabase.app",
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
export const db = getDatabase(app);
export const auth = getAuth(app);

export const ADMIN_EMAIL = "940822ts@gmail.com";
