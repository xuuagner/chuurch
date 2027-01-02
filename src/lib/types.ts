export type Role = "user" | "admin";
export type MediaType = "image" | "video";
export type ContentStatus = "published" | "hidden";
export type VoteValue = 1 | -1;
export type SortMode = "hot" | "new" | "top";
export type Tag = "Classic" | "Video" | "Gaming" | "Tech" | "Chaos" | "Archive";
export type TagFilter = "All" | Tag;

export const TAGS: Tag[] = ["Classic", "Video", "Gaming", "Tech", "Chaos", "Archive"];
export const TAG_FILTERS: TagFilter[] = ["All", ...TAGS];
export const SORT_MODES: SortMode[] = ["hot", "new", "top"];

export type Profile = {
  id: string;
  handle: string;
  display_name: string;
  role: Role;
  created_at: string;
  avatar_url?: string | null;
};

export type Post = {
  id: string;
  author_id: string;
  title: string;
  media_url: string;
  media_type: MediaType;
  mime_type: string;
  tag: Tag;
  score: number;
  upvotes: number;
  downvotes: number;
  comment_count: number;
  status: ContentStatus;
  created_at: string;
  author_handle?: string;
  author_avatar_url?: string | null;
};

export type Comment = {
  id: string;
  post_id: string | null;
  update_id?: string | null;
  parent_id: string | null;
  author_id: string;
  body: string;
  status: ContentStatus;
  created_at: string;
  author_handle?: string;
  author_avatar_url?: string | null;
};

export type UpdatePost = {
  id: string;
  author_id: string;
  title: string;
  body: string;
  link_url: string | null;
  link_title: string | null;
  link_image: string | null;
  link_site_name: string | null;
  media_url: string | null;
  mime_type: string | null;
  score: number;
  upvotes: number;
  downvotes: number;
  comment_count: number;
  created_at: string;
  updated_at: string | null;
  author_handle?: string;
  author_avatar_url?: string | null;
};

export type CommentNode = Comment & {
  depth: number;
  replies: CommentNode[];
};

export type SessionUser = {
  id: string;
  handle: string;
  display_name: string;
  role: Role;
  email?: string;
  avatar_url?: string | null;
};
