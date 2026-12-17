/**
 * Firebase setup. The web config isn't secret (it ships inside every build), so the
 * amphora-astro values are built in. A .env.local (see .env.example) overrides them,
 * e.g. to point a build at a different project.
 */
import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyAaH0pOydd00e6p-ymf1FB0YPh7Ebq4AIg',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'amphora-astro.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'amphora-astro',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:494889627780:web:1d71f81d2e0116a46d52d1',
};

/** false only if the config is blanked out; the sign-in screen then says so */
export const firebaseConfigured = !!(config.apiKey && config.projectId && config.appId);

let app: FirebaseApp | undefined, auth: Auth | undefined, db: Firestore | undefined;
if (firebaseConfigured) {
  app = initializeApp(config);
  auth = getAuth(app);
  db = getFirestore(app);
}
export { auth, db };
