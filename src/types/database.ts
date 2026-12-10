/**
 * Database types in the same shape `supabase gen types typescript` produces.
 * Regenerate after changing migrations:
 *   npx supabase gen types typescript --project-id <id> > src/types/database.ts
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type UserRole = "user" | "admin";
type ReportStatus = "open" | "reviewing" | "resolved" | "dismissed";
type ReportReason = "spam" | "harassment" | "inappropriate" | "impersonation" | "other";

export type MessageRow = {
  id: string;
  seq: number;
  conversation_id: string;
  sender_id: string;
  client_id: string;
  body: string | null;
  image_path: string | null;
  created_at: string;
};

export type ProfileRow = {
  id: string;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  role: UserRole;
  is_premium: boolean;
  premium_since: string | null;
  stripe_customer_id: string | null;
  created_at: string;
};

export type ConversationMemberRow = {
  conversation_id: string;
  user_id: string;
  joined_at: string;
  last_delivered_seq: number;
  last_read_seq: number;
};

export type ReportRow = {
  id: string;
  reporter_id: string;
  reported_user_id: string;
  conversation_id: string | null;
  reason: ReportReason;
  details: string | null;
  status: ReportStatus;
  admin_note: string | null;
  created_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
};

export type ConversationSummaryRow = {
  conversation_id: string;
  other_user_id: string;
  other_display_name: string;
  other_avatar_url: string | null;
  other_is_premium: boolean;
  last_message_id: string | null;
  last_message_seq: number;
  last_message_body: string | null;
  last_message_has_image: boolean;
  last_message_sender_id: string | null;
  last_message_at: string | null;
  unread_count: number;
  my_last_read_seq: number;
  other_last_read_seq: number;
  other_last_delivered_seq: number;
  is_blocked: boolean;
  created_at: string;
};

export type ExploreProfileRow = {
  id: string;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  is_premium: boolean;
  conversation_id: string | null;
};

export type AdminUserRow = {
  id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  role: UserRole;
  is_premium: boolean;
  created_at: string;
  message_count: number;
  reports_received: number;
  total_count: number;
};

export type Database = {
  __InternalSupabase: { PostgrestVersion: "12" };
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow;
        Insert: Partial<ProfileRow> & { id: string; display_name: string };
        Update: Partial<ProfileRow>;
        Relationships: [];
      };
      conversations: {
        Row: {
          id: string;
          dm_key: string;
          created_at: string;
          last_message_id: string | null;
          last_message_seq: number;
          last_message_at: string | null;
        };
        Insert: { id?: string; dm_key: string };
        Update: { last_message_id?: string | null };
        Relationships: [];
      };
      conversation_members: {
        Row: ConversationMemberRow;
        Insert: { conversation_id: string; user_id: string };
        Update: Partial<ConversationMemberRow>;
        Relationships: [
          {
            foreignKeyName: "conversation_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      messages: {
        Row: MessageRow;
        Insert: {
          id?: string;
          conversation_id: string;
          sender_id: string;
          client_id: string;
          body?: string | null;
          image_path?: string | null;
          /** Only set by the seed script (service role); the app always uses the DB default. */
          created_at?: string;
        };
        Update: never;
        Relationships: [
          {
            foreignKeyName: "messages_sender_id_fkey";
            columns: ["sender_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      blocks: {
        Row: { blocker_id: string; blocked_id: string; created_at: string };
        Insert: { blocker_id: string; blocked_id: string };
        Update: never;
        Relationships: [];
      };
      reports: {
        Row: ReportRow;
        Insert: {
          reporter_id: string;
          reported_user_id: string;
          conversation_id?: string | null;
          reason: ReportReason;
          details?: string | null;
        };
        Update: {
          status?: ReportStatus;
          admin_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "reports_reporter_id_fkey";
            columns: ["reporter_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reports_reported_user_id_fkey";
            columns: ["reported_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      start_conversation: { Args: { p_other_user_id: string }; Returns: string };
      send_message: {
        Args: { p_conversation_id: string; p_client_id: string; p_body?: string | null; p_image_path?: string | null };
        Returns: MessageRow;
      };
      get_my_conversations: { Args: Record<PropertyKey, never>; Returns: ConversationSummaryRow[] };
      mark_conversation_read: { Args: { p_conversation_id: string; p_up_to_seq: number }; Returns: undefined };
      mark_all_delivered: { Args: Record<PropertyKey, never>; Returns: undefined };
      explore_profiles: { Args: { p_search?: string | null; p_limit?: number }; Returns: ExploreProfileRow[] };
      admin_metrics: { Args: { p_days?: number }; Returns: Json };
      admin_list_users: {
        Args: { p_search?: string | null; p_limit?: number; p_offset?: number };
        Returns: AdminUserRow[];
      };
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
    };
    Enums: {
      user_role: UserRole;
      report_status: ReportStatus;
      report_reason: ReportReason;
    };
    CompositeTypes: { [_ in never]: never };
  };
};

export type Tables<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];
export type Enums<T extends keyof Database["public"]["Enums"]> = Database["public"]["Enums"][T];
