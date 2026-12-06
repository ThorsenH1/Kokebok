import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

// Public Firebase client configuration for Familiens Kokebok (kokebok-c5c07)
// Security is enforced by Firestore Security Rules, not by keeping client config hidden.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyBMK0Jx68u5aVoxkXsPK-pRKyPyJE45FrU',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'kokebok-c5c07.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'kokebok-c5c07',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'kokebok-c5c07.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '915848411687',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:915848411687:web:3c06c872db49c677b56c02',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('profile');
googleProvider.addScope('email');
googleProvider.setCustomParameters({ prompt: 'select_account' });
