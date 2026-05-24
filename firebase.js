// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore"
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyBEC5tL0KK6LjnAQh8-Ur9g62CDwzs9hGk",
  authDomain: "myprojekt-e5808.firebaseapp.com",
  databaseURL: "https://myprojekt-e5808-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "myprojekt-e5808",
  storageBucket: "myprojekt-e5808.firebasestorage.app",
  messagingSenderId: "153009137571",
  appId: "1:153009137571:web:38d280548c941c8690dc16"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

const database = getFirestore(app)

export { app, database }