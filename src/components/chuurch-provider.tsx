"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { authCallbackUrl, validatePasswordSignIn, validatePasswordSignUp } from "@/lib/auth";
import { getRuntimeMode } from "@/lib/config";
import { runPasskeyRegistration, runPasskeySignIn, type PasskeyCeremonyResult } from "@/lib/passkeys";
import {
  mapCommentRow,
  mergeCommentsForPost,
  mergeCommentsForUpdate,
  publishedCommentCount,
  publishedUpdateCommentCount,
  shouldFetchPostComments,
} from "@/lib/comments";
import {
  applyAvatarToAuthoredItems,
  avatarObjectPath,
  extractAvatarStoragePath,
  validateAvatarFile,
} from "@/lib/avatars";
import { DEMO_COMMENTS, DEMO_GUEST, DEMO_POSTS, DEMO_UPDATES } from "@/lib/demo-data";
import { useHydrated } from "@/lib/use-hydrated";
import {
  addDemoComment,
  addDemoPost,
  addDemoUpdateComment,
  deleteDemoComment,
  deleteDemoPost,
  deleteDemoUpdate,
  loadDemoState,
  resetDemoState,
  resolveDemoMediaUrls,
  resolveDemoUpdateMediaUrls,
  saveDemoUpdate,
  setDemoAvatar,
  setDemoCommentStatus,
  setDemoPostStatus,
  setDemoUser,
  voteDemoPost,
  voteDemoUpdate,
  type DemoState,
} from "@/lib/demo-store";
import {
  appendFeedPage,
  dedupePostsById,
  liveFeedQuery,
  mapPostRow,
  pageHasMore,
} from "@/lib/feed";
import { extensionForMime, validateMediaFile } from "@/lib/media";
import { deletePostAndCleanupStorage } from "@/lib/storage";
import { COMMENT_MAX, COMMENT_MIN } from "@/lib/limits";
import { fallbackPreview, type LinkPreview } from "@/lib/link-preview";
import {
  mapUpdateRow,
  updatesPageHasMore,
  updatesPageRange,
  validateUpdateInput,
} from "@/lib/updates";
import { createClient } from "@/lib/supabase/client";
import type {
  Comment,
  ContentStatus,
  Post,
  SessionUser,
  SortMode,
  Tag,
  TagFilter,
  UpdatePost,
} from "@/lib/types";
import { applyVoteDelta, nextVote, type VoteState } from "@/lib/votes";

type SubmitInput = {
  title: string;
  tag: Tag;
  file: File;
};

export type SaveUpdateInput = {
  id?: string;
  title: string;
  body: string;
  linkUrl?: string | null;
  file?: File | null;
  removeVideo?: boolean;
};

type FeedQuery = {
  sort: SortMode;
  tag: TagFilter;
};

type ChuurchContextValue = {
  ready: boolean;
  demoMode: boolean;
  configMissing: boolean;
  user: SessionUser | null;
  posts: Post[];
  updates: UpdatePost[];
  comments: Comment[];
  votes: Record<string, VoteState>;
  updateVotes: Record<string, VoteState>;
  error: string | null;
  feedHasMore: boolean;
  feedLoadingMore: boolean;
  updatesHasMore: boolean;
  updatesLoadingMore: boolean;
  commentsLoading: Record<string, boolean>;
  refresh: () => Promise<void>;
  setFeedQuery: (query: FeedQuery) => Promise<void>;
  loadMorePosts: () => Promise<void>;
  loadUpdates: () => Promise<void>;
  loadMoreUpdates: () => Promise<void>;
  loadPost: (postId: string) => Promise<Post | null>;
  loadUpdate: (updateId: string) => Promise<UpdatePost | null>;
  loadComments: (postId: string) => Promise<void>;
  loadUpdateComments: (updateId: string) => Promise<void>;
  vote: (postId: string, value: 1 | -1) => Promise<void>;
  voteUpdate: (updateId: string, value: 1 | -1) => Promise<void>;
  addComment: (postId: string, body: string, parentId?: string | null) => Promise<void>;
  addUpdateComment: (updateId: string, body: string, parentId?: string | null) => Promise<void>;
  submitPost: (input: SubmitInput) => Promise<string>;
  saveUpdate: (input: SaveUpdateInput) => Promise<string>;
  previewUpdateLink: (url: string) => Promise<LinkPreview>;
  hidePost: (postId: string) => Promise<void>;
  deletePost: (postId: string) => Promise<void>;
  deleteUpdate: (updateId: string) => Promise<void>;
  hideComment: (commentId: string) => Promise<void>;
  deleteComment: (commentId: string) => Promise<void>;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signUpWithPassword: (email: string, password: string) => Promise<void>;
  signInWithMagicLink: (email: string) => Promise<void>;
  signInWithPasskey: () => Promise<PasskeyCeremonyResult>;
  registerPasskey: () => Promise<PasskeyCeremonyResult>;
  signOut: () => Promise<void>;
  enterDemo: (role: "user" | "admin") => void;
  resetDemo: () => Promise<void>;
  updateAvatar: (file: File) => Promise<void>;
  removeAvatar: () => Promise<void>;
};

const ChuurchContext = createContext<ChuurchContextValue | null>(null);

function mapProfile(row: {
  id: string;
  handle: string;
  display_name: string;
  role: "user" | "admin";
  email?: string;
  avatar_url?: string | null;
}): SessionUser {
  return {
    id: row.id,
    handle: row.handle,
    display_name: row.display_name,
    role: row.role,
    email: row.email,
    avatar_url: row.avatar_url ?? null,
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read that file."));
    reader.readAsDataURL(file);
  });
}

export function ChuurchProvider({ children }: { children: ReactNode }) {
  const runtimeMode = getRuntimeMode();
  const demoMode = runtimeMode === "demo";
  const liveMode = runtimeMode === "live";
  const configMissing = runtimeMode === "misconfigured";
  const hydrated = useHydrated();
  const [ready, setReady] = useState(demoMode || configMissing);
  const [user, setUser] = useState<SessionUser | null>(demoMode ? DEMO_GUEST : null);
  const [posts, setPosts] = useState<Post[]>(demoMode ? DEMO_POSTS : []);
  const [updates, setUpdates] = useState<UpdatePost[]>(demoMode ? DEMO_UPDATES : []);
  const [comments, setComments] = useState<Comment[]>(demoMode ? DEMO_COMMENTS : []);
  const [votes, setVotes] = useState<Record<string, VoteState>>({});
  const [updateVotes, setUpdateVotes] = useState<Record<string, VoteState>>({});
  const [error, setError] = useState<string | null>(null);
  const [demoState, setDemoState] = useState<DemoState | null>(null);
  const [feedHasMore, setFeedHasMore] = useState(false);
  const [feedLoadingMore, setFeedLoadingMore] = useState(false);
  const [updatesHasMore, setUpdatesHasMore] = useState(false);
  const [updatesLoadingMore, setUpdatesLoadingMore] = useState(false);
  const [commentsLoading, setCommentsLoading] = useState<Record<string, boolean>>({});

  const userRef = useRef(user);
  const feedQueryRef = useRef<FeedQuery>({ sort: "hot", tag: "All" });
  const feedPageRef = useRef(0);
  const loadedCommentPostsRef = useRef(new Set<string>());
  const loadingCommentPostsRef = useRef(new Set<string>());
  const loadedCommentUpdatesRef = useRef(new Set<string>());
  const loadingCommentUpdatesRef = useRef(new Set<string>());
  const updatesPageRef = useRef(0);
  const updatesLoadedRef = useRef(false);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const applyDemo = useCallback(async (state: DemoState) => {
    setDemoState(state);
    setUser(state.user);
    setComments(state.comments);
    setVotes(state.votes);
    setUpdateVotes(state.updateVotes ?? {});
    setPosts(await resolveDemoMediaUrls(state.posts));
    setUpdates(await resolveDemoUpdateMediaUrls(state.updates ?? []));
    setFeedHasMore(false);
    setUpdatesHasMore(false);
  }, []);

  const fetchSessionUser = useCallback(async (): Promise<SessionUser | null> => {
    const supabase = createClient();
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser();

    if (!authUser) return null;
    const { data: profile } = await supabase
      .from("profiles")
      .select("id, handle, display_name, role, avatar_url")
      .eq("id", authUser.id)
      .maybeSingle();
    if (!profile) return null;
    return mapProfile({ ...profile, email: authUser.email });
  }, []);

  const fetchLiveUpdatesPage = useCallback(async (pageIndex: number) => {
    const supabase = createClient();
    const { from, to } = updatesPageRange(pageIndex);
    const { data, error: updateError } = await supabase
      .from("updates")
      .select("*, profiles:author_id(handle, avatar_url)")
      .order("created_at", { ascending: false })
      .range(from, to);
    if (updateError) throw updateError;
    return (data ?? []).map((row) => mapUpdateRow(row));
  }, []);

  const fetchLiveFeedPage = useCallback(
    async (query: FeedQuery, pageIndex: number, sessionUser: SessionUser | null) => {
      const supabase = createClient();
      const spec = liveFeedQuery({
        sort: query.sort,
        tag: query.tag,
        pageIndex,
        includeHidden: sessionUser?.role === "admin",
      });

      let postsQuery = supabase.from("posts").select("*, profiles:author_id(handle, avatar_url)");
      if (!spec.includeHidden) {
        postsQuery = postsQuery.eq("status", "published");
      }
      if (spec.includeVideoMedia) {
        postsQuery = postsQuery.or("tag.eq.Video,media_type.eq.video");
      } else if (spec.tag) {
        postsQuery = postsQuery.eq("tag", spec.tag);
      }
      for (const order of spec.orders) {
        postsQuery = postsQuery.order(order.column, { ascending: order.ascending });
      }
      const { data: postRows, error: postError } = await postsQuery.range(spec.from, spec.to);
      if (postError) throw postError;
      return (postRows ?? []).map((row) => mapPostRow(row));
    },
    [],
  );

  const fetchVotes = useCallback(async (sessionUser: SessionUser | null) => {
    if (!sessionUser) {
      setVotes({});
      return;
    }
    const supabase = createClient();
    const { data: voteRows } = await supabase.from("votes").select("post_id, update_id, value").eq("user_id", sessionUser.id);
    const nextVotes: Record<string, VoteState> = {};
    const nextUpdateVotes: Record<string, VoteState> = {};
    for (const vote of voteRows ?? []) {
      if (vote.post_id) nextVotes[vote.post_id] = vote.value as VoteState;
      if (vote.update_id) nextUpdateVotes[vote.update_id] = vote.value as VoteState;
    }
    setVotes(nextVotes);
    setUpdateVotes(nextUpdateVotes);
  }, []);

  const refreshLive = useCallback(async () => {
    const sessionUser = await fetchSessionUser();
    setUser(sessionUser);
    userRef.current = sessionUser;

    const page = await fetchLiveFeedPage(feedQueryRef.current, 0, sessionUser);
    setPosts(dedupePostsById(page));
    feedPageRef.current = 0;
    setFeedHasMore(pageHasMore(page.length));
    setComments([]);
    loadedCommentPostsRef.current = new Set();
    loadingCommentPostsRef.current = new Set();
    loadedCommentUpdatesRef.current = new Set();
    loadingCommentUpdatesRef.current = new Set();
    setCommentsLoading({});
    if (updatesLoadedRef.current) {
      const updatePage = await fetchLiveUpdatesPage(0);
      setUpdates(updatePage);
      updatesPageRef.current = 0;
      setUpdatesHasMore(updatesPageHasMore(updatePage.length));
    }
    await fetchVotes(sessionUser);
  }, [fetchLiveFeedPage, fetchLiveUpdatesPage, fetchSessionUser, fetchVotes]);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      if (configMissing) {
        return;
      }
      if (demoMode) {
        await applyDemo(loadDemoState());
      } else {
        await refreshLive();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load chuurch.");
    } finally {
      setReady(true);
    }
  }, [applyDemo, configMissing, demoMode, refreshLive]);

  const setFeedQuery = useCallback(
    async (query: FeedQuery) => {
      feedQueryRef.current = query;
      if (!liveMode) return;
      setError(null);
      setReady(false);
      try {
        const page = await fetchLiveFeedPage(query, 0, userRef.current);
        setPosts(dedupePostsById(page));
        feedPageRef.current = 0;
        setFeedHasMore(pageHasMore(page.length));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load chuurch.");
      } finally {
        setReady(true);
      }
    },
    [fetchLiveFeedPage, liveMode],
  );

  const loadMorePosts = useCallback(async () => {
    if (!liveMode || feedLoadingMore || !feedHasMore) return;
    setFeedLoadingMore(true);
    setError(null);
    try {
      const nextPage = feedPageRef.current + 1;
      const page = await fetchLiveFeedPage(feedQueryRef.current, nextPage, userRef.current);
      setPosts((current) => appendFeedPage(current, page));
      feedPageRef.current = nextPage;
      setFeedHasMore(pageHasMore(page.length));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load more memes.");
    } finally {
      setFeedLoadingMore(false);
    }
  }, [feedHasMore, feedLoadingMore, fetchLiveFeedPage, liveMode]);

  const loadUpdates = useCallback(async () => {
    if (!liveMode) return;
    setError(null);
    try {
      const page = await fetchLiveUpdatesPage(0);
      setUpdates(page);
      updatesPageRef.current = 0;
      updatesLoadedRef.current = true;
      setUpdatesHasMore(updatesPageHasMore(page.length));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load updates.");
    }
  }, [fetchLiveUpdatesPage, liveMode]);

  const loadMoreUpdates = useCallback(async () => {
    if (!liveMode || updatesLoadingMore || !updatesHasMore) return;
    setUpdatesLoadingMore(true);
    setError(null);
    try {
      const nextPage = updatesPageRef.current + 1;
      const page = await fetchLiveUpdatesPage(nextPage);
      setUpdates((current) => {
        const seen = new Set(current.map((item) => item.id));
        return [...current, ...page.filter((item) => !seen.has(item.id))];
      });
      updatesPageRef.current = nextPage;
      setUpdatesHasMore(updatesPageHasMore(page.length));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load more updates.");
    } finally {
      setUpdatesLoadingMore(false);
    }
  }, [fetchLiveUpdatesPage, liveMode, updatesHasMore, updatesLoadingMore]);

  const loadUpdate = useCallback(
    async (updateId: string) => {
      const existing = updates.find((update) => update.id === updateId);
      if (existing) return existing;
      if (!liveMode) return updates.find((update) => update.id === updateId) ?? null;

      const supabase = createClient();
      const { data, error: updateError } = await supabase
        .from("updates")
        .select("*, profiles:author_id(handle, avatar_url)")
        .eq("id", updateId)
        .maybeSingle();
      if (updateError) throw updateError;
      if (!data) return null;
      const mapped = mapUpdateRow(data);
      setUpdates((current) => (current.some((item) => item.id === mapped.id) ? current : [mapped, ...current]));
      return mapped;
    },
    [liveMode, updates],
  );

  const loadPost = useCallback(
    async (postId: string) => {
      const existing = posts.find((post) => post.id === postId);
      if (existing) return existing;
      if (!liveMode) return null;

      const supabase = createClient();
      const { data, error: postError } = await supabase
        .from("posts")
        .select("*, profiles:author_id(handle, avatar_url)")
        .eq("id", postId)
        .maybeSingle();
      if (postError) throw postError;
      if (!data) return null;
      const mapped = mapPostRow(data);
      setPosts((current) => appendFeedPage(current, [mapped]));
      return mapped;
    },
    [liveMode, posts],
  );

  const loadComments = useCallback(
    async (postId: string) => {
      if (
        !shouldFetchPostComments({
          demoMode: !liveMode,
          loadedPostIds: loadedCommentPostsRef.current,
          loadingPostIds: loadingCommentPostsRef.current,
          postId,
        })
      ) {
        return;
      }

      loadingCommentPostsRef.current.add(postId);
      setCommentsLoading((current) => ({ ...current, [postId]: true }));
      try {
        const supabase = createClient();
        let commentsQuery = supabase
          .from("comments")
          .select("*, profiles:author_id(handle, avatar_url)")
          .eq("post_id", postId)
          .order("created_at", { ascending: true });
        if (userRef.current?.role !== "admin") {
          commentsQuery = commentsQuery.eq("status", "published");
        }
        const { data: commentRows, error: commentError } = await commentsQuery;
        if (commentError) throw commentError;
        const mapped = (commentRows ?? []).map((row) => mapCommentRow(row));
        setComments((current) => mergeCommentsForPost(current, postId, mapped));
        const count = publishedCommentCount(mapped, postId);
        setPosts((current) =>
          current.map((post) => (post.id === postId ? { ...post, comment_count: count } : post)),
        );
        loadedCommentPostsRef.current.add(postId);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load comments.");
      } finally {
        loadingCommentPostsRef.current.delete(postId);
        setCommentsLoading((current) => ({ ...current, [postId]: false }));
      }
    },
    [liveMode],
  );

  const reloadPostComments = useCallback(
    async (postId: string) => {
      loadedCommentPostsRef.current.delete(postId);
      await loadComments(postId);
    },
    [loadComments],
  );

  const loadUpdateComments = useCallback(
    async (updateId: string) => {
      if (
        !shouldFetchPostComments({
          demoMode: !liveMode,
          loadedPostIds: loadedCommentUpdatesRef.current,
          loadingPostIds: loadingCommentUpdatesRef.current,
          postId: updateId,
        })
      ) {
        return;
      }

      loadingCommentUpdatesRef.current.add(updateId);
      setCommentsLoading((current) => ({ ...current, [updateId]: true }));
      try {
        const supabase = createClient();
        let commentsQuery = supabase
          .from("comments")
          .select("*, profiles:author_id(handle, avatar_url)")
          .eq("update_id", updateId)
          .order("created_at", { ascending: true });
        if (userRef.current?.role !== "admin") {
          commentsQuery = commentsQuery.eq("status", "published");
        }
        const { data: commentRows, error: commentError } = await commentsQuery;
        if (commentError) throw commentError;
        const mapped = (commentRows ?? []).map((row) => mapCommentRow(row));
        setComments((current) => mergeCommentsForUpdate(current, updateId, mapped));
        const count = publishedUpdateCommentCount(mapped, updateId);
        setUpdates((current) =>
          current.map((update) => (update.id === updateId ? { ...update, comment_count: count } : update)),
        );
        loadedCommentUpdatesRef.current.add(updateId);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load comments.");
      } finally {
        loadingCommentUpdatesRef.current.delete(updateId);
        setCommentsLoading((current) => ({ ...current, [updateId]: false }));
      }
    },
    [liveMode],
  );

  const reloadUpdateComments = useCallback(
    async (updateId: string) => {
      loadedCommentUpdatesRef.current.delete(updateId);
      await loadUpdateComments(updateId);
    },
    [loadUpdateComments],
  );

  useEffect(() => {
    if (!hydrated) return;
    // Load persisted demo state or the live Supabase session after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- data fetching after hydration
    void refresh();
  }, [hydrated, refresh]);

  useEffect(() => {
    if (!liveMode) return;
    const supabase = createClient();
    const { data } = supabase.auth.onAuthStateChange(() => {
      void refresh();
    });
    return () => data.subscription.unsubscribe();
  }, [liveMode, refresh]);

  const requireUser = useCallback(() => {
    if (!user) {
      throw new Error("Sign in to continue.");
    }
    return user;
  }, [user]);

  const vote = useCallback(
    async (postId: string, value: 1 | -1) => {
      if (demoMode) {
        const state = demoState ?? loadDemoState();
        await applyDemo(voteDemoPost(state, postId, value));
        return;
      }
      const sessionUser = requireUser();
      const supabase = createClient();
      const current = votes[postId] ?? 0;
      const next = nextVote(current, value);
      if (current === value) {
        const { error: deleteError } = await supabase
          .from("votes")
          .delete()
          .eq("post_id", postId)
          .eq("user_id", sessionUser.id);
        if (deleteError) throw deleteError;
      } else {
        const { error: upsertError } = await supabase.from("votes").upsert(
          {
            post_id: postId,
            user_id: sessionUser.id,
            value,
          },
          { onConflict: "post_id,user_id" },
        );
        if (upsertError) throw upsertError;
      }
      setVotes((prev) => {
        const updated = { ...prev };
        if (next === 0) delete updated[postId];
        else updated[postId] = next;
        return updated;
      });
      setPosts((prev) =>
        prev.map((post) => (post.id === postId ? { ...post, ...applyVoteDelta(post, current, next) } : post)),
      );
    },
    [applyDemo, demoMode, demoState, requireUser, votes],
  );

  const voteUpdate = useCallback(
    async (updateId: string, value: 1 | -1) => {
      if (demoMode) {
        const state = demoState ?? loadDemoState();
        await applyDemo(voteDemoUpdate(state, updateId, value));
        return;
      }
      const sessionUser = requireUser();
      const supabase = createClient();
      const current = updateVotes[updateId] ?? 0;
      const next = nextVote(current, value);
      if (current === value) {
        const { error: deleteError } = await supabase
          .from("votes")
          .delete()
          .eq("update_id", updateId)
          .eq("user_id", sessionUser.id);
        if (deleteError) throw deleteError;
      } else {
        const { error: upsertError } = await supabase.from("votes").upsert(
          {
            update_id: updateId,
            user_id: sessionUser.id,
            value,
          },
          { onConflict: "update_id,user_id" },
        );
        if (upsertError) throw upsertError;
      }
      setUpdateVotes((prev) => {
        const updated = { ...prev };
        if (next === 0) delete updated[updateId];
        else updated[updateId] = next;
        return updated;
      });
      setUpdates((prev) =>
        prev.map((update) => (update.id === updateId ? { ...update, ...applyVoteDelta(update, current, next) } : update)),
      );
    },
    [applyDemo, demoMode, demoState, requireUser, updateVotes],
  );

  const addComment = useCallback(
    async (postId: string, body: string, parentId: string | null = null) => {
      if (!body.trim()) throw new Error("Write a comment first.");
      if (body.trim().length > COMMENT_MAX) throw new Error(`Comments must be ${COMMENT_MIN}–${COMMENT_MAX} characters.`);
      if (demoMode) {
        const state = demoState ?? loadDemoState();
        await applyDemo(addDemoComment(state, postId, body, parentId));
        return;
      }
      const sessionUser = requireUser();
      const supabase = createClient();
      const { error: insertError } = await supabase.from("comments").insert({
        post_id: postId,
        parent_id: parentId,
        author_id: sessionUser.id,
        body: body.trim(),
      });
      if (insertError) throw insertError;
      await reloadPostComments(postId);
    },
    [applyDemo, demoMode, demoState, reloadPostComments, requireUser],
  );

  const addUpdateComment = useCallback(
    async (updateId: string, body: string, parentId: string | null = null) => {
      if (!body.trim()) throw new Error("Write a comment first.");
      if (body.trim().length > COMMENT_MAX) throw new Error(`Comments must be ${COMMENT_MIN}–${COMMENT_MAX} characters.`);
      if (demoMode) {
        const state = demoState ?? loadDemoState();
        await applyDemo(addDemoUpdateComment(state, updateId, body, parentId));
        return;
      }
      const sessionUser = requireUser();
      const supabase = createClient();
      const { error: insertError } = await supabase.from("comments").insert({
        update_id: updateId,
        parent_id: parentId,
        author_id: sessionUser.id,
        body: body.trim(),
      });
      if (insertError) throw insertError;
      await reloadUpdateComments(updateId);
    },
    [applyDemo, demoMode, demoState, reloadUpdateComments, requireUser],
  );

  const previewUpdateLink = useCallback(async (url: string) => {
    try {
      const response = await fetch("/api/link-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      if (!response.ok) return fallbackPreview(url);
      return (await response.json()) as LinkPreview;
    } catch {
      return fallbackPreview(url);
    }
  }, []);

  const saveUpdate = useCallback(
    async (input: SaveUpdateInput) => {
      const validation = validateUpdateInput({
        title: input.title,
        body: input.body,
        linkUrl: input.linkUrl,
      });
      if (!validation.ok) throw new Error(validation.error);

      let preview: LinkPreview | null = null;
      if (validation.linkUrl) {
        preview = await previewUpdateLink(validation.linkUrl);
      }

      let mimeType: string | null = null;
      if (input.file) {
        const media = validateMediaFile(input.file);
        if (!media.ok) throw new Error(media.error);
        if (media.mediaType !== "video") throw new Error("Updates can attach an MP4 clip only.");
        mimeType = media.mimeType;
      }

      if (demoMode) {
        if (userRef.current?.role !== "admin") throw new Error("Only admins can publish updates.");
        const state = demoState ?? loadDemoState();
        const next = await saveDemoUpdate(state, {
          id: input.id,
          title: validation.title,
          body: validation.body,
          link_url: validation.linkUrl,
          link_title: preview?.title ?? null,
          link_image: preview?.image ?? null,
          link_site_name: preview?.siteName ?? null,
          file: input.file,
          mimeType,
          removeVideo: input.removeVideo,
        });
        await applyDemo(next);
        return input.id ?? next.updates[0]?.id ?? "";
      }

      const sessionUser = requireUser();
      if (sessionUser.role !== "admin") throw new Error("Only admins can publish updates.");
      const supabase = createClient();

      let mediaUrl: string | null | undefined;
      if (input.file && mimeType) {
        const path = `${sessionUser.id}/${crypto.randomUUID()}.${extensionForMime(mimeType)}`;
        const { error: uploadError } = await supabase.storage.from("memes").upload(path, input.file, {
          contentType: mimeType,
          upsert: false,
        });
        if (uploadError) throw uploadError;
        mediaUrl = supabase.storage.from("memes").getPublicUrl(path).data.publicUrl;
      } else if (input.removeVideo) {
        mediaUrl = null;
      }

      const payload = {
        title: validation.title,
        body: validation.body,
        link_url: validation.linkUrl,
        link_title: preview?.title ?? null,
        link_image: preview?.image ?? null,
        link_site_name: preview?.siteName ?? null,
        ...(mediaUrl !== undefined ? { media_url: mediaUrl, mime_type: mediaUrl ? mimeType : null } : {}),
      };

      if (input.id) {
        const { error: updateError } = await supabase.from("updates").update(payload).eq("id", input.id);
        if (updateError) throw updateError;
        const { data } = await supabase
          .from("updates")
          .select("*, profiles:author_id(handle, avatar_url)")
          .eq("id", input.id)
          .maybeSingle();
        if (data) {
          const mapped = mapUpdateRow(data);
          setUpdates((current) => current.map((item) => (item.id === input.id ? mapped : item)));
        }
        return input.id;
      }

      const { data: inserted, error: insertError } = await supabase
        .from("updates")
        .insert({
          author_id: sessionUser.id,
          ...payload,
          media_url: mediaUrl ?? null,
          mime_type: mediaUrl ? mimeType : null,
        })
        .select("id")
        .single();
      if (insertError) throw insertError;
      const page = await fetchLiveUpdatesPage(0);
      setUpdates(page);
      updatesPageRef.current = 0;
      updatesLoadedRef.current = true;
      setUpdatesHasMore(updatesPageHasMore(page.length));
      return inserted.id as string;
    },
    [applyDemo, demoMode, demoState, fetchLiveUpdatesPage, previewUpdateLink, requireUser],
  );

  const deleteUpdate = useCallback(
    async (updateId: string) => {
      if (demoMode) {
        const state = demoState ?? loadDemoState();
        await applyDemo(deleteDemoUpdate(state, updateId));
        return;
      }
      if (userRef.current?.role !== "admin") throw new Error("Only admins can delete updates.");
      const supabase = createClient();
      let mediaUrl = updates.find((update) => update.id === updateId)?.media_url ?? null;
      if (!mediaUrl) {
        const { data } = await supabase.from("updates").select("media_url").eq("id", updateId).maybeSingle();
        mediaUrl = data?.media_url ?? null;
      }
      await deletePostAndCleanupStorage({
        mediaUrl,
        deleteRow: async () => {
          const { error: deleteError } = await supabase.from("updates").delete().eq("id", updateId);
          if (deleteError) throw deleteError;
        },
        removeObject: async (path) => supabase.storage.from("memes").remove([path]),
      });
      setUpdates((current) => current.filter((update) => update.id !== updateId));
      setComments((current) => current.filter((comment) => comment.update_id !== updateId));
      loadedCommentUpdatesRef.current.delete(updateId);
    },
    [applyDemo, demoMode, demoState, updates],
  );

  const submitPost = useCallback(
    async ({ title, tag, file }: SubmitInput) => {
      const validation = validateMediaFile(file);
      if (!validation.ok) throw new Error(validation.error);
      if (!title.trim()) throw new Error("Add a title.");

      if (demoMode) {
        const state = demoState ?? loadDemoState();
        const next = await addDemoPost(state, {
          title,
          tag,
          file,
          mimeType: validation.mimeType,
          mediaType: validation.mediaType,
        });
        await applyDemo(next);
        return next.posts[0]?.id ?? "";
      }

      const sessionUser = requireUser();
      const supabase = createClient();
      const path = `${sessionUser.id}/${crypto.randomUUID()}.${extensionForMime(validation.mimeType)}`;
      const { error: uploadError } = await supabase.storage.from("memes").upload(path, file, {
        contentType: validation.mimeType,
        upsert: false,
      });
      if (uploadError) throw uploadError;
      const { data: publicUrl } = supabase.storage.from("memes").getPublicUrl(path);
      const { data: inserted, error: insertError } = await supabase
        .from("posts")
        .insert({
          author_id: sessionUser.id,
          title: title.trim(),
          media_url: publicUrl.publicUrl,
          media_type: validation.mediaType,
          mime_type: validation.mimeType,
          tag,
        })
        .select("id")
        .single();
      if (insertError) throw insertError;
      const page = await fetchLiveFeedPage(feedQueryRef.current, 0, sessionUser);
      setPosts(dedupePostsById(page));
      feedPageRef.current = 0;
      setFeedHasMore(pageHasMore(page.length));
      return inserted.id as string;
    },
    [applyDemo, demoMode, demoState, fetchLiveFeedPage, requireUser],
  );

  const hidePost = useCallback(
    async (postId: string) => {
      if (demoMode) {
        const state = demoState ?? loadDemoState();
        await applyDemo(setDemoPostStatus(state, postId, "hidden"));
        return;
      }
      const supabase = createClient();
      const { error: updateError } = await supabase.from("posts").update({ status: "hidden" }).eq("id", postId);
      if (updateError) throw updateError;
      setPosts((current) => {
        if (userRef.current?.role === "admin") {
          return current.map((post) => (post.id === postId ? { ...post, status: "hidden" } : post));
        }
        return current.filter((post) => post.id !== postId);
      });
    },
    [applyDemo, demoMode, demoState],
  );

  const deletePost = useCallback(
    async (postId: string) => {
      if (demoMode) {
        const state = demoState ?? loadDemoState();
        await applyDemo(deleteDemoPost(state, postId));
        return;
      }
      const supabase = createClient();
      let mediaUrl = posts.find((post) => post.id === postId)?.media_url ?? null;
      if (!mediaUrl) {
        const { data } = await supabase.from("posts").select("media_url").eq("id", postId).maybeSingle();
        mediaUrl = data?.media_url ?? null;
      }
      await deletePostAndCleanupStorage({
        mediaUrl,
        deleteRow: async () => {
          const { error: deleteError } = await supabase.from("posts").delete().eq("id", postId);
          if (deleteError) throw deleteError;
        },
        removeObject: async (path) => supabase.storage.from("memes").remove([path]),
      });
      setPosts((current) => current.filter((post) => post.id !== postId));
      setComments((current) => current.filter((comment) => comment.post_id !== postId));
      loadedCommentPostsRef.current.delete(postId);
    },
    [applyDemo, demoMode, demoState, posts],
  );

  const hideComment = useCallback(
    async (commentId: string) => {
      if (demoMode) {
        const state = demoState ?? loadDemoState();
        await applyDemo(setDemoCommentStatus(state, commentId, "hidden" as ContentStatus));
        return;
      }
      const target = comments.find((comment) => comment.id === commentId);
      const supabase = createClient();
      const { error: updateError } = await supabase.from("comments").update({ status: "hidden" }).eq("id", commentId);
      if (updateError) throw updateError;
      if (target?.post_id) await reloadPostComments(target.post_id);
      if (target?.update_id) await reloadUpdateComments(target.update_id);
    },
    [applyDemo, comments, demoMode, demoState, reloadPostComments, reloadUpdateComments],
  );

  const deleteComment = useCallback(
    async (commentId: string) => {
      if (demoMode) {
        const state = demoState ?? loadDemoState();
        await applyDemo(deleteDemoComment(state, commentId));
        return;
      }
      const target = comments.find((comment) => comment.id === commentId);
      const supabase = createClient();
      const { error: deleteError } = await supabase.from("comments").delete().eq("id", commentId);
      if (deleteError) throw deleteError;
      if (target?.post_id) await reloadPostComments(target.post_id);
      if (target?.update_id) await reloadUpdateComments(target.update_id);
    },
    [applyDemo, comments, demoMode, demoState, reloadPostComments, reloadUpdateComments],
  );

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    const validation = validatePasswordSignIn(password);
    if (!validation.ok) throw new Error(validation.error);
    const supabase = createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    if (signInError) throw signInError;
    await refreshLive();
  }, [refreshLive]);

  const signUpWithPassword = useCallback(async (email: string, password: string) => {
    const validation = validatePasswordSignUp(email, password);
    if (!validation.ok) throw new Error(validation.error);
    const supabase = createClient();
    const { error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: authCallbackUrl(window.location.origin) },
    });
    if (signUpError) throw signUpError;
    await refreshLive();
  }, [refreshLive]);

  const signInWithPasskey = useCallback(async () => {
    const supabase = createClient();
    const result = await runPasskeySignIn(supabase.auth);
    if (result.ok) await refreshLive();
    return result;
  }, [refreshLive]);

  const registerPasskey = useCallback(async () => {
    const supabase = createClient();
    return runPasskeyRegistration(supabase.auth);
  }, []);

  const signInWithMagicLink = useCallback(async (email: string) => {
    const supabase = createClient();
    const { error: otpError } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    if (otpError) throw otpError;
  }, []);

  const signOut = useCallback(async () => {
    if (demoMode) {
      await applyDemo(setDemoUser(demoState ?? loadDemoState(), "user"));
      return;
    }
    const supabase = createClient();
    await supabase.auth.signOut();
    await refreshLive();
  }, [applyDemo, demoMode, demoState, refreshLive]);

  const enterDemo = useCallback(
    (role: "user" | "admin") => {
      const state = setDemoUser(demoState ?? loadDemoState(), role);
      void applyDemo(state);
    },
    [applyDemo, demoState],
  );

  const applyLocalAvatar = useCallback((avatarUrl: string | null) => {
    setUser((current) => (current ? { ...current, avatar_url: avatarUrl } : current));
    setPosts((current) =>
      userRef.current ? applyAvatarToAuthoredItems(current, userRef.current.id, avatarUrl) : current,
    );
    setUpdates((current) =>
      userRef.current ? applyAvatarToAuthoredItems(current, userRef.current.id, avatarUrl) : current,
    );
    setComments((current) =>
      userRef.current ? applyAvatarToAuthoredItems(current, userRef.current.id, avatarUrl) : current,
    );
  }, []);

  const updateAvatar = useCallback(
    async (file: File) => {
      const validation = validateAvatarFile(file);
      if (!validation.ok) throw new Error(validation.error);

      if (demoMode) {
        const dataUrl = await readFileAsDataUrl(file);
        const state = demoState ?? loadDemoState();
        await applyDemo(setDemoAvatar(state, dataUrl));
        return;
      }

      const sessionUser = requireUser();
      const supabase = createClient();
      const path = avatarObjectPath(sessionUser.id, validation.mimeType);
      const previousPath = extractAvatarStoragePath(sessionUser.avatar_url);
      const { error: uploadError } = await supabase.storage.from("avatars").upload(path, file, {
        contentType: validation.mimeType,
        upsert: true,
      });
      if (uploadError) throw uploadError;
      const { data: publicUrl } = supabase.storage.from("avatars").getPublicUrl(path);
      const avatarUrl = `${publicUrl.publicUrl}?v=${Date.now()}`;
      const { error: updateError } = await supabase
        .from("profiles")
        .update({ avatar_url: publicUrl.publicUrl })
        .eq("id", sessionUser.id);
      if (updateError) throw updateError;
      if (previousPath && previousPath !== path) {
        await supabase.storage.from("avatars").remove([previousPath]);
      }
      applyLocalAvatar(avatarUrl);
    },
    [applyDemo, applyLocalAvatar, demoMode, demoState, requireUser],
  );

  const removeAvatar = useCallback(async () => {
    if (demoMode) {
      const state = demoState ?? loadDemoState();
      await applyDemo(setDemoAvatar(state, null));
      return;
    }

    const sessionUser = requireUser();
    const supabase = createClient();
    const previousPath = extractAvatarStoragePath(sessionUser.avatar_url);
    const { error: updateError } = await supabase
      .from("profiles")
      .update({ avatar_url: null })
      .eq("id", sessionUser.id);
    if (updateError) throw updateError;
    if (previousPath) {
      await supabase.storage.from("avatars").remove([previousPath]);
    }
    applyLocalAvatar(null);
  }, [applyDemo, applyLocalAvatar, demoMode, demoState, requireUser]);

  const resetDemo = useCallback(async () => {
    await applyDemo(resetDemoState());
  }, [applyDemo]);

  const value = useMemo<ChuurchContextValue>(
    () => ({
      ready,
      demoMode,
      configMissing,
      user,
      posts,
      updates,
      comments,
      votes,
      updateVotes,
      error,
      feedHasMore,
      feedLoadingMore,
      updatesHasMore,
      updatesLoadingMore,
      commentsLoading,
      refresh,
      setFeedQuery,
      loadMorePosts,
      loadUpdates,
      loadMoreUpdates,
      loadPost,
      loadUpdate,
      loadComments,
      loadUpdateComments,
      vote,
      voteUpdate,
      addComment,
      addUpdateComment,
      submitPost,
      saveUpdate,
      previewUpdateLink,
      hidePost,
      deletePost,
      deleteUpdate,
      hideComment,
      deleteComment,
      signInWithPassword,
      signUpWithPassword,
      signInWithMagicLink,
      signInWithPasskey,
      registerPasskey,
      signOut,
      enterDemo,
      resetDemo,
      updateAvatar,
      removeAvatar,
    }),
    [
      ready,
      demoMode,
      configMissing,
      user,
      posts,
      updates,
      comments,
      votes,
      updateVotes,
      error,
      feedHasMore,
      feedLoadingMore,
      updatesHasMore,
      updatesLoadingMore,
      commentsLoading,
      refresh,
      setFeedQuery,
      loadMorePosts,
      loadUpdates,
      loadMoreUpdates,
      loadPost,
      loadUpdate,
      loadComments,
      loadUpdateComments,
      vote,
      voteUpdate,
      addComment,
      addUpdateComment,
      submitPost,
      saveUpdate,
      previewUpdateLink,
      hidePost,
      deletePost,
      deleteUpdate,
      hideComment,
      deleteComment,
      signInWithPassword,
      signUpWithPassword,
      signInWithMagicLink,
      signInWithPasskey,
      registerPasskey,
      signOut,
      enterDemo,
      resetDemo,
      updateAvatar,
      removeAvatar,
    ],
  );

  return <ChuurchContext.Provider value={value}>{children}</ChuurchContext.Provider>;
}

export function useChuurch() {
  const context = useContext(ChuurchContext);
  if (!context) throw new Error("useChuurch must be used within ChuurchProvider");
  return context;
}
