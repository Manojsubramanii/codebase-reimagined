
import {
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";

import {
  doc,
  getDoc,
} from "firebase/firestore";

// @ts-ignore -- the JavaScript Firebase module has no declaration file.
import { auth, db } from "../lib/firebase";

export async function loginUser(
  email: string,
  password: string
) {
  // Step 1: Verify email and password
  const result = await signInWithEmailAndPassword(
    auth,
    email.trim(),
    password
  );

  const firebaseUser = result.user;

  try {
    // Step 2: Get user details from Firestore
    const userRef = doc(db, "users", firebaseUser.uid);
    const userSnapshot = await getDoc(userRef);

    if (!userSnapshot.exists()) {
      throw new Error("User profile not found.");
    }

    const userData = userSnapshot.data();

    // Step 3: Check account status
    if (userData["active"] !== true) {
      throw new Error("Your account is inactive.");
    }

    // Step 4: Check user role
    if (
      !["owner", "hr", "manager"].includes(userData["role"])
    ) {
      throw new Error("Invalid user role.");
    }

    return {
      uid: firebaseUser.uid,
      name: userData["name"],
      email: firebaseUser.email,
      role: userData["role"] as "owner" | "hr" | "manager",
    };

  } catch (error) {
    await signOut(auth);
    throw error;
  }
}

export async function logoutUser() {
  await signOut(auth);
}
