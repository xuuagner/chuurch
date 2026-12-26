import { applyVoteDelta, nextVote, type VoteState } from "./votes";
import { DEMO_ADMIN, DEMO_COMMENTS, DEMO_GUEST, DEMO_POSTS } from "./demo-data";
import type { Comment, ContentStatus, Post, SessionUser, Tag } from "./types";
import { extensionForMime } from "./media";

const STATE_KEY = "chuurch-demo-v2";
const MEDIA_DB = "chuurch-demo-media";
const MEDIA_STORE = "files";

export type DemoState = {
  user: SessionUser;
  posts: Post[];
  comments: Comment[];
  votes: Record<string, VoteState>;
  avatars: Record<string, string | null>;
};

function defaultAvatars(): Record<string, string | null> {
  return {
    [DEMO_GUEST.id]: DEMO_GUEST.avatar_url ?? null,
    [DEMO_ADMIN.id]: DEMO_ADMIN.avatar_url ?? null,
  };
}

function withAuthorAvatars(state: DemoState): DemoState {
  const avatarFor = (authorId: string) => state.avatars[authorId] ?? null;
  return {
    ...state,
    user: { ...state.user, avatar_url: avatarFor(state.user.id) },
    posts: state.posts.map((post) => ({ ...post, author_avatar_url: avatarFor(post.author_id) })),
    comments: state.comments.map((comment) => ({
      ...comment,
      author_avatar_url: avatarFor(comment.author_id),
    })),
  };
}

function defaultState(): DemoState {
  return withAuthorAvatars({
    user: DEMO_GUEST,
    posts: DEMO_POSTS.map((post) => ({ ...post })),
    comments: DEMO_COMMENTS.map((comment) => ({ ...comment })),
    votes: {},
    avatars: defaultAvatars(),
  });
}

export function loadDemoState(): DemoState {
  if (typeof window === "undefined") return defaultState();
  try {
    const raw = window.localStorage.getItem(STATE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw) as DemoState;
    if (!parsed.posts?.length) return defaultState();
    return withAuthorAvatars({
      user: parsed.user ?? DEMO_GUEST,
      posts: parsed.posts,
      comments: parsed.comments ?? [],
      votes: parsed.votes ?? {},
      avatars: { ...defaultAvatars(), ...(parsed.avatars ?? {}) },
    });
  } catch {
    return defaultState();
  }
}

export function saveDemoState(state: DemoState) {
  window.localStorage.setItem(STATE_KEY, JSON.stringify(state));
}

export function resetDemoState(): DemoState {
  const state = defaultState();
  saveDemoState(state);
  return state;
}

export function setDemoUser(state: DemoState, role: "user" | "admin"): DemoState {
  const next = withAuthorAvatars({ ...state, user: role === "admin" ? DEMO_ADMIN : DEMO_GUEST });
  saveDemoState(next);
  return next;
}

export function setDemoAvatar(state: DemoState, avatarUrl: string | null): DemoState {
  const next = withAuthorAvatars({
    ...state,
    avatars: { ...state.avatars, [state.user.id]: avatarUrl },
  });
  saveDemoState(next);
  return next;
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(MEDIA_DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(MEDIA_STORE)) {
        db.createObjectStore(MEDIA_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function putDemoMedia(id: string, blob: Blob): Promise<void> {
  const db = await openMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE, "readwrite");
    tx.objectStore(MEDIA_STORE).put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function getDemoMedia(id: string): Promise<Blob | null> {
  const db = await openMediaDb();
  const blob = await new Promise<Blob | null>((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE, "readonly");
    const request = tx.objectStore(MEDIA_STORE).get(id);
    request.onsuccess = () => resolve((request.result as Blob | undefined) ?? null);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return blob;
}

export async function resolveDemoMediaUrls(posts: Post[]): Promise<Post[]> {
  const resolved: Post[] = [];
  for (const post of posts) {
    if (!post.media_url.startsWith("idb:")) {
      resolved.push(post);
      continue;
    }
    const id = post.media_url.slice(4);
    const blob = await getDemoMedia(id);
    resolved.push({
      ...post,
      media_url: blob ? URL.createObjectURL(blob) : post.media_url,
    });
  }
  return resolved;
}

export function voteDemoPost(state: DemoState, postId: string, clicked: 1 | -1): DemoState {
  const previous = state.votes[postId] ?? 0;
  const nextVoteValue = nextVote(previous, clicked);
  const posts = state.posts.map((post) => {
    if (post.id !== postId) return post;
    return { ...post, ...applyVoteDelta(post, previous, nextVoteValue) };
  });
  const votes = { ...state.votes };
  if (nextVoteValue === 0) delete votes[postId];
  else votes[postId] = nextVoteValue;
  const next = { ...state, posts, votes };
  saveDemoState(next);
  return next;
}

export function addDemoComment(
  state: DemoState,
  postId: string,
  body: string,
  parentId: string | null,
): DemoState {
  const comment: Comment = {
    id: crypto.randomUUID(),
    post_id: postId,
    parent_id: parentId,
    author_id: state.user.id,
    body: body.trim(),
    status: "published",
    created_at: new Date().toISOString(),
    author_handle: state.user.handle,
    author_avatar_url: state.user.avatar_url ?? null,
  };
  const comments = [...state.comments, comment];
  const posts = state.posts.map((post) =>
    post.id === postId ? { ...post, comment_count: post.comment_count + 1 } : post,
  );
  const next = { ...state, comments, posts };
  saveDemoState(next);
  return next;
}

export async function addDemoPost(
  state: DemoState,
  input: { title: string; tag: Tag; file: File; mimeType: string; mediaType: "image" | "video" },
): Promise<DemoState> {
  const id = crypto.randomUUID();
  await putDemoMedia(id, input.file);
  const post: Post = {
    id,
    author_id: state.user.id,
    title: input.title.trim(),
    media_url: `idb:${id}`,
    media_type: input.mediaType,
    mime_type: input.mimeType,
    tag: input.tag,
    score: 0,
    upvotes: 0,
    downvotes: 0,
    comment_count: 0,
    status: "published",
    created_at: new Date().toISOString(),
    author_handle: state.user.handle,
    author_avatar_url: state.user.avatar_url ?? null,
  };
  const next = { ...state, posts: [post, ...state.posts] };
  saveDemoState(next);
  return next;
}

export function setDemoPostStatus(state: DemoState, postId: string, status: ContentStatus): DemoState {
  const posts = state.posts.map((post) => (post.id === postId ? { ...post, status } : post));
  const next = { ...state, posts };
  saveDemoState(next);
  return next;
}

export function deleteDemoPost(state: DemoState, postId: string): DemoState {
  const next = {
    ...state,
    posts: state.posts.filter((post) => post.id !== postId),
    comments: state.comments.filter((comment) => comment.post_id !== postId),
  };
  saveDemoState(next);
  return next;
}

export function setDemoCommentStatus(state: DemoState, commentId: string, status: ContentStatus): DemoState {
  const comments = state.comments.map((comment) =>
    comment.id === commentId ? { ...comment, status } : comment,
  );
  const target = comments.find((comment) => comment.id === commentId);
  const posts = state.posts.map((post) => {
    if (!target || post.id !== target.post_id) return post;
    const comment_count = comments.filter(
      (comment) => comment.post_id === post.id && comment.status === "published",
    ).length;
    return { ...post, comment_count };
  });
  const next = { ...state, comments, posts };
  saveDemoState(next);
  return next;
}

export function deleteDemoComment(state: DemoState, commentId: string): DemoState {
  const target = state.comments.find((comment) => comment.id === commentId);
  const comments = state.comments.filter(
    (comment) => comment.id !== commentId && comment.parent_id !== commentId,
  );
  const posts = state.posts.map((post) => {
    if (!target || post.id !== target.post_id) return post;
    const comment_count = comments.filter(
      (comment) => comment.post_id === post.id && comment.status === "published",
    ).length;
    return { ...post, comment_count };
  });
  const next = { ...state, comments, posts };
  saveDemoState(next);
  return next;
}

export function demoFileName(mimeType: string): string {
  return `meme.${extensionForMime(mimeType)}`;
}
