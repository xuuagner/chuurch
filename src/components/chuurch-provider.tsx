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
  publishedCommentCount,
  shouldFetchPostComments,
} from "@/lib/comments";
import {
  applyAvatarToAuthoredItems,
  avatarObjectPath,
  extractAvatarStoragePath,
  validateAvatarFile,
} from "@/lib/avatars";
import { DEMO_COMMENTS, DEMO_GUEST, DEMO_POSTS } from "@/lib/demo-data";
import { useHydrated } from "@/lib/use-hydrated";
import {
  addDemoComment,
  addDemoPost,
  deleteDemoComment,
  deleteDemoPost,
  loadDemoState,
  resetDemoState,
  resolveDemoMediaUrls,
  setDemoAvatar,
  setDemoCommentStatus,
  setDemoPostStatus,
  setDemoUser,
  voteDemoPost,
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
import { createClient } from "@/lib/supabase/client";
import type {
  Comment,
  ContentStatus,
  Post,
  SessionUser,
  SortMode,
  Tag,
  TagFilter,
} from "@/lib/types";
import { applyVoteDelta, nextVote, type VoteState } from "@/lib/votes";

type SubmitInput = {
  title: string;
  tag: Tag;
  file: File;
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
  comments: Comment[];
  votes: Record<string, VoteState>;
  error: string | null;
  feedHasMore: boolean;
  feedLoadingMore: boolean;
  commentsLoading: Record<string, boolean>;
  refresh: () => Promise<void>;
  setFeedQuery: (query: FeedQuery) => Promise<void>;
  loadMorePosts: () => Promise<void>;
  loadPost: (postId: string) => Promise<Post | null>;
  loadComments: (postId: string) => Promise<void>;
  vote: (postId: string, value: 1 | -1) => Promise<void>;
  addComment: (postId: string, body: string, parentId?: string | null) => Promise<void>;
  submitPost: (input: SubmitInput) => Promise<string>;
  hidePost: (postId: string) => Promise<void>;
  deletePost: (postId: string) => Promise<void>;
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
  const [comments, setComments] = useState<Comment[]>(demoMode ? DEMO_COMMENTS : []);
  const [votes, setVotes] = useState<Record<string, VoteState>>({});
  const [error, setError] = useState<string | null>(null);
  const [demoState, setDemoState] = useState<DemoState | null>(null);
  const [feedHasMore, setFeedHasMore] = useState(false);
  const [feedLoadingMore, setFeedLoadingMore] = useState(false);
  const [commentsLoading, setCommentsLoading] = useState<Record<string, boolean>>({});

  const userRef = useRef(user);
  const feedQueryRef = useRef<FeedQuery>({ sort: "hot", tag: "All" });
  const feedPageRef = useRef(0);
  const loadedCommentPostsRef = useRef(new Set<string>());
  const loadingCommentPostsRef = useRef(new Set<string>());

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const applyDemo = useCallback(async (state: DemoState) => {
    setDemoState(state);
    setUser(state.user);
    setComments(state.comments);
    setVotes(state.votes);
    setPosts(await resolveDemoMediaUrls(state.posts));
    setFeedHasMore(false);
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
    const { data: voteRows } = await supabase.from("votes").select("post_id, value").eq("user_id", sessionUser.id);
    const nextVotes: Record<string, VoteState> = {};
    for (const vote of voteRows ?? []) {
      nextVotes[vote.post_id] = vote.value as VoteState;
    }
    setVotes(nextVotes);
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
    setCommentsLoading({});
    await fetchVotes(sessionUser);
  }, [fetchLiveFeedPage, fetchSessionUser, fetchVotes]);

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
        const { error: upsertError } = await supabase.from("votes").upsert({
          post_id: postId,
          user_id: sessionUser.id,
          value,
        });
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

  const addComment = useCallback(
    async (postId: string, body: string, parentId: string | null = null) => {
      if (!body.trim()) throw new Error("Write a comment first.");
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
      if (target) await reloadPostComments(target.post_id);
    },
    [applyDemo, comments, demoMode, demoState, reloadPostComments],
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
      if (target) await reloadPostComments(target.post_id);
    },
    [applyDemo, comments, demoMode, demoState, reloadPostComments],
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
      comments,
      votes,
      error,
      feedHasMore,
      feedLoadingMore,
      commentsLoading,
      refresh,
      setFeedQuery,
      loadMorePosts,
      loadPost,
      loadComments,
      vote,
      addComment,
      submitPost,
      hidePost,
      deletePost,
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
      comments,
      votes,
      error,
      feedHasMore,
      feedLoadingMore,
      commentsLoading,
      refresh,
      setFeedQuery,
      loadMorePosts,
      loadPost,
      loadComments,
      vote,
      addComment,
      submitPost,
      hidePost,
      deletePost,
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
