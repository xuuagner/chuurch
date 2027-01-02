import { applyVoteDelta, nextVote, type VoteState } from "./votes";
import { DEMO_ADMIN, DEMO_COMMENTS, DEMO_GUEST, DEMO_POSTS, DEMO_UPDATES } from "./demo-data";
import type { Comment, ContentStatus, Post, SessionUser, Tag, UpdatePost } from "./types";
import { extensionForMime } from "./media";

const STATE_KEY = "chuurch-demo-v3";
const MEDIA_DB = "chuurch-demo-media";
const MEDIA_STORE = "files";

export type DemoState = {
  user: SessionUser;
  posts: Post[];
  updates: UpdatePost[];
  comments: Comment[];
  votes: Record<string, VoteState>;
  updateVotes: Record<string, VoteState>;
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
    updates: (state.updates ?? []).map((update) => ({ ...update, author_avatar_url: avatarFor(update.author_id) })),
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
    updates: DEMO_UPDATES.map((update) => ({ ...update })),
    comments: DEMO_COMMENTS.map((comment) => ({ ...comment })),
    votes: {},
    updateVotes: {},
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
      updates: parsed.updates?.length ? parsed.updates : DEMO_UPDATES.map((update) => ({ ...update })),
      comments: parsed.comments ?? [],
      votes: parsed.votes ?? {},
      updateVotes: parsed.updateVotes ?? {},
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

export async function resolveDemoUpdateMediaUrls(updates: UpdatePost[]): Promise<UpdatePost[]> {
  const resolved: UpdatePost[] = [];
  for (const update of updates) {
    if (!update.media_url?.startsWith("idb:")) {
      resolved.push(update);
      continue;
    }
    const id = update.media_url.slice(4);
    const blob = await getDemoMedia(id);
    resolved.push({
      ...update,
      media_url: blob ? URL.createObjectURL(blob) : update.media_url,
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
  const updates = state.updates.map((update) => {
    if (!target || update.id !== target.update_id) return update;
    const comment_count = comments.filter(
      (comment) => comment.update_id === update.id && comment.status === "published",
    ).length;
    return { ...update, comment_count };
  });
  const next = { ...state, comments, posts, updates };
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
  const updates = state.updates.map((update) => {
    if (!target || update.id !== target.update_id) return update;
    const comment_count = comments.filter(
      (comment) => comment.update_id === update.id && comment.status === "published",
    ).length;
    return { ...update, comment_count };
  });
  const next = { ...state, comments, posts, updates };
  saveDemoState(next);
  return next;
}

export function voteDemoUpdate(state: DemoState, updateId: string, clicked: 1 | -1): DemoState {
  const previous = state.updateVotes[updateId] ?? 0;
  const nextVoteValue = nextVote(previous, clicked);
  const updates = state.updates.map((update) => {
    if (update.id !== updateId) return update;
    return { ...update, ...applyVoteDelta(update, previous, nextVoteValue) };
  });
  const updateVotes = { ...state.updateVotes };
  if (nextVoteValue === 0) delete updateVotes[updateId];
  else updateVotes[updateId] = nextVoteValue;
  const next = { ...state, updates, updateVotes };
  saveDemoState(next);
  return next;
}

export function addDemoUpdateComment(
  state: DemoState,
  updateId: string,
  body: string,
  parentId: string | null,
): DemoState {
  const comment: Comment = {
    id: crypto.randomUUID(),
    post_id: null,
    update_id: updateId,
    parent_id: parentId,
    author_id: state.user.id,
    body: body.trim(),
    status: "published",
    created_at: new Date().toISOString(),
    author_handle: state.user.handle,
    author_avatar_url: state.user.avatar_url ?? null,
  };
  const comments = [...state.comments, comment];
  const updates = state.updates.map((update) =>
    update.id === updateId ? { ...update, comment_count: update.comment_count + 1 } : update,
  );
  const next = { ...state, comments, updates };
  saveDemoState(next);
  return next;
}

export async function saveDemoUpdate(
  state: DemoState,
  input: {
    id?: string;
    title: string;
    body: string;
    link_url: string | null;
    link_title: string | null;
    link_image: string | null;
    link_site_name: string | null;
    file?: File | null;
    mimeType?: string | null;
    removeVideo?: boolean;
  },
): Promise<DemoState> {
  const now = new Date().toISOString();
  let mediaUrl: string | null | undefined;
  let mimeType: string | null | undefined;
  if (input.file) {
    const mediaId = crypto.randomUUID();
    await putDemoMedia(mediaId, input.file);
    mediaUrl = `idb:${mediaId}`;
    mimeType = input.mimeType ?? "video/mp4";
  } else if (input.removeVideo) {
    mediaUrl = null;
    mimeType = null;
  }

  if (input.id) {
    const updates = state.updates.map((update) => {
      if (update.id !== input.id) return update;
      return {
        ...update,
        title: input.title.trim(),
        body: input.body.trim(),
        link_url: input.link_url,
        link_title: input.link_title,
        link_image: input.link_image,
        link_site_name: input.link_site_name,
        media_url: mediaUrl === undefined ? update.media_url : mediaUrl,
        mime_type: mimeType === undefined ? update.mime_type : mimeType,
        updated_at: now,
      };
    });
    const next = { ...state, updates };
    saveDemoState(next);
    return next;
  }

  const update: UpdatePost = {
    id: crypto.randomUUID(),
    author_id: state.user.id,
    title: input.title.trim(),
    body: input.body.trim(),
    link_url: input.link_url,
    link_title: input.link_title,
    link_image: input.link_image,
    link_site_name: input.link_site_name,
    media_url: mediaUrl ?? null,
    mime_type: mimeType ?? null,
    score: 0,
    upvotes: 0,
    downvotes: 0,
    comment_count: 0,
    created_at: now,
    updated_at: null,
    author_handle: state.user.handle,
    author_avatar_url: state.user.avatar_url ?? null,
  };
  const next = { ...state, updates: [update, ...state.updates] };
  saveDemoState(next);
  return next;
}

export function deleteDemoUpdate(state: DemoState, updateId: string): DemoState {
  const next = {
    ...state,
    updates: state.updates.filter((update) => update.id !== updateId),
    comments: state.comments.filter((comment) => comment.update_id !== updateId),
  };
  saveDemoState(next);
  return next;
}

export function demoFileName(mimeType: string): string {
  return `meme.${extensionForMime(mimeType)}`;
}
