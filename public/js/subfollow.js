import { collection, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db } from "./firebase.js";
import { APP_ROOM_ID } from "./config.js";
import { setState, registerUnsubscribe } from "./store.js";

export function setupSubFollowListener(uid) {
  if (!uid) return;
  const q = query(
    collection(db, "artifacts", APP_ROOM_ID, "public", "data", "sub_follows"),
    where("followerId", "==", uid)
  );
  const unsub = onSnapshot(q, (snapshot) => {
    const subFollows = snapshot.docs.map(doc => ({
      id: doc.id,
      followerId: doc.data().followerId,
      followingId: doc.data().followingId,
      timestamp: doc.data().timestamp,
    }));
    setState({ subFollows });
  }, (error) => {
    console.error("Error fetching sub-follows:", error);
  });
  registerUnsubscribe("subFollows", unsub);
}