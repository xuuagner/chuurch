"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { isSupabaseConfigured } from "@/lib/config";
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
  setDemoCommentStatus,
  setDemoPostStatus,
  setDemoUser,
  voteDemoPost,
  type DemoState,
} from "@/lib/demo-store";
import { extensionForMime, validateMediaFile } from "@/lib/media";
import { createClient } from "@/lib/supabase/client";
import type {
  Comment,
  ContentStatus,
  Post,
  SessionUser,
  Tag,
} from "@/lib/types";
import type { VoteState } from "@/lib/votes";

type SubmitInput = {
  title: string;
  tag: Tag;
  file: File;
};

type ChuurchContextValue = {
  ready: boolean;
  demoMode: boolean;
  user: SessionUser | null;
  posts: Post[];
  comments: Comment[];
  votes: Record<string, VoteState>;
  error: string | null;
  refresh: () => Promise<void>;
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
  signOut: () => Promise<void>;
  enterDemo: (role: "user" | "admin") => void;
  resetDemo: () => Promise<void>;
};

const ChuurchContext = createContext<ChuurchContextValue | null>(null);

function mapProfile(row: {
  id: string;
  handle: string;
  display_name: string;
  role: "user" | "admin";
  email?: string;
}): SessionUser {
  return {
    id: row.id,
    handle: row.handle,
    display_name: row.display_name,
    role: row.role,
    email: row.email,
  };
}

export function ChuurchProvider({ children }: { children: ReactNode }) {
  const demoMode = !isSupabaseConfigured();
  const hydrated = useHydrated();
  const [ready, setReady] = useState(demoMode);
  const [user, setUser] = useState<SessionUser | null>(demoMode ? DEMO_GUEST : null);
  const [posts, setPosts] = useState<Post[]>(demoMode ? DEMO_POSTS : []);
  const [comments, setComments] = useState<Comment[]>(demoMode ? DEMO_COMMENTS : []);
  const [votes, setVotes] = useState<Record<string, VoteState>>({});
  const [error, setError] = useState<string | null>(null);
  const [demoState, setDemoState] = useState<DemoState | null>(null);

  const applyDemo = useCallback(async (state: DemoState) => {
    setDemoState(state);
    setUser(state.user);
    setComments(state.comments);
    setVotes(state.votes);
    setPosts(await resolveDemoMediaUrls(state.posts));
  }, []);

  const refreshLive = useCallback(async () => {
    const supabase = createClient();
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser();

    let sessionUser: SessionUser | null = null;
    if (authUser) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("id, handle, display_name, role")
        .eq("id", authUser.id)
        .maybeSingle();
      if (profile) {
        sessionUser = mapProfile({ ...profile, email: authUser.email });
      }
    }
    setUser(sessionUser);

    const postsQuery = supabase
      .from("posts")
      .select("*, profiles:author_id(handle)")
      .order("created_at", { ascending: false });

    const { data: postRows, error: postError } = sessionUser?.role === "admin"
      ? await postsQuery
      : await postsQuery.eq("status", "published");
    if (postError) throw postError;

    const mappedPosts: Post[] = (postRows ?? []).map((row) => ({
      id: row.id,
      author_id: row.author_id,
      title: row.title,
      media_url: row.media_url,
      media_type: row.media_type,
      mime_type: row.mime_type,
      tag: row.tag,
      score: row.score,
      upvotes: row.upvotes,
      downvotes: row.downvotes,
      comment_count: row.comment_count,
      status: row.status,
      created_at: row.created_at,
      author_handle: Array.isArray(row.profiles) ? row.profiles[0]?.handle : row.profiles?.handle,
    }));
    setPosts(mappedPosts);

    const commentsQuery = supabase
      .from("comments")
      .select("*, profiles:author_id(handle)")
      .order("created_at", { ascending: true });
    const { data: commentRows, error: commentError } = sessionUser?.role === "admin"
      ? await commentsQuery
      : await commentsQuery.eq("status", "published");
    if (commentError) throw commentError;

    setComments(
      (commentRows ?? []).map((row) => ({
        id: row.id,
        post_id: row.post_id,
        parent_id: row.parent_id,
        author_id: row.author_id,
        body: row.body,
        status: row.status,
        created_at: row.created_at,
        author_handle: Array.isArray(row.profiles) ? row.profiles[0]?.handle : row.profiles?.handle,
      })),
    );

    if (sessionUser) {
      const { data: voteRows } = await supabase.from("votes").select("post_id, value").eq("user_id", sessionUser.id);
      const nextVotes: Record<string, VoteState> = {};
      for (const vote of voteRows ?? []) {
        nextVotes[vote.post_id] = vote.value as VoteState;
      }
      setVotes(nextVotes);
    } else {
      setVotes({});
    }
  }, []);

  const refresh = useCallback(async () => {
    setError(null);
    try {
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
  }, [applyDemo, demoMode, refreshLive]);

  useEffect(() => {
    if (!hydrated) return;
    // Load persisted demo state or the live Supabase session after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- data fetching after hydration
    void refresh();
  }, [hydrated, refresh]);

  useEffect(() => {
    if (demoMode) return;
    const supabase = createClient();
    const { data } = supabase.auth.onAuthStateChange(() => {
      void refresh();
    });
    return () => data.subscription.unsubscribe();
  }, [demoMode, refresh]);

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
      await refreshLive();
    },
    [applyDemo, demoMode, demoState, refreshLive, requireUser, votes],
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
      await refreshLive();
    },
    [applyDemo, demoMode, demoState, refreshLive, requireUser],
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
      await refreshLive();
      return inserted.id as string;
    },
    [applyDemo, demoMode, demoState, refreshLive, requireUser],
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
      await refreshLive();
    },
    [applyDemo, demoMode, demoState, refreshLive],
  );

  const deletePost = useCallback(
    async (postId: string) => {
      if (demoMode) {
        const state = demoState ?? loadDemoState();
        await applyDemo(deleteDemoPost(state, postId));
        return;
      }
      const supabase = createClient();
      const { error: deleteError } = await supabase.from("posts").delete().eq("id", postId);
      if (deleteError) throw deleteError;
      await refreshLive();
    },
    [applyDemo, demoMode, demoState, refreshLive],
  );

  const hideComment = useCallback(
    async (commentId: string) => {
      if (demoMode) {
        const state = demoState ?? loadDemoState();
        await applyDemo(setDemoCommentStatus(state, commentId, "hidden" as ContentStatus));
        return;
      }
      const supabase = createClient();
      const { error: updateError } = await supabase.from("comments").update({ status: "hidden" }).eq("id", commentId);
      if (updateError) throw updateError;
      await refreshLive();
    },
    [applyDemo, demoMode, demoState, refreshLive],
  );

  const deleteComment = useCallback(
    async (commentId: string) => {
      if (demoMode) {
        const state = demoState ?? loadDemoState();
        await applyDemo(deleteDemoComment(state, commentId));
        return;
      }
      const supabase = createClient();
      const { error: deleteError } = await supabase.from("comments").delete().eq("id", commentId);
      if (deleteError) throw deleteError;
      await refreshLive();
    },
    [applyDemo, demoMode, demoState, refreshLive],
  );

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    const supabase = createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    if (signInError) throw signInError;
    await refreshLive();
  }, [refreshLive]);

  const signUpWithPassword = useCallback(async (email: string, password: string) => {
    const supabase = createClient();
    const { error: signUpError } = await supabase.auth.signUp({ email, password });
    if (signUpError) throw signUpError;
    await refreshLive();
  }, [refreshLive]);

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

  const resetDemo = useCallback(async () => {
    await applyDemo(resetDemoState());
  }, [applyDemo]);

  const value = useMemo<ChuurchContextValue>(
    () => ({
      ready,
      demoMode,
      user,
      posts,
      comments,
      votes,
      error,
      refresh,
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
      signOut,
      enterDemo,
      resetDemo,
    }),
    [
      ready,
      demoMode,
      user,
      posts,
      comments,
      votes,
      error,
      refresh,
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
      signOut,
      enterDemo,
      resetDemo,
    ],
  );

  return <ChuurchContext.Provider value={value}>{children}</ChuurchContext.Provider>;
}

export function useChuurch() {
  const context = useContext(ChuurchContext);
  if (!context) throw new Error("useChuurch must be used within ChuurchProvider");
  return context;
}
