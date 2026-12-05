// Üretilmiş dosya: Supabase `generate_typescript_types` (proje: aroma app). Elle düzenlemeyin.
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      categories: {
        Row: {
          id: number
          key: string
          name_i18n: NonNullable<Json>
          sort: number
        }
        ComputedFields: never
        Insert: {
          id?: never
          key: string
          name_i18n: NonNullable<Json>
          sort?: number
        }
        Update: {
          id?: never
          key?: string
          name_i18n?: NonNullable<Json>
          sort?: number
        }
        Relationships: []
      }
      dishes: {
        Row: {
          allergens: string[]
          category_id: number
          created_at: string
          description_i18n: NonNullable<Json>
          id: string
          image_path: string | null
          is_active: boolean
          name_i18n: NonNullable<Json>
          tags: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allergens?: string[]
          category_id: number
          created_at?: string
          description_i18n?: NonNullable<Json>
          id?: string
          image_path?: string | null
          is_active?: boolean
          name_i18n: NonNullable<Json>
          tags?: string[]
          updated_at?: string
        }
        Update: {
          allergens?: string[]
          category_id?: number
          created_at?: string
          description_i18n?: NonNullable<Json>
          id?: string
          image_path?: string | null
          is_active?: boolean
          name_i18n?: NonNullable<Json>
          tags?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dishes_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          anonymized_at: string | null
          created_at: string
          firm_id: string
          first_name: string
          id: string
          is_active: boolean
          last_name: string
          last_name_key: string | null
          phone_last4: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          anonymized_at?: never
          created_at?: never
          firm_id: string
          first_name: string
          id?: string
          is_active?: boolean
          last_name: string
          last_name_key?: never
          phone_last4: string
          updated_at?: never
        }
        Update: {
          anonymized_at?: never
          created_at?: never
          firm_id?: string
          first_name?: string
          id?: never
          is_active?: boolean
          last_name?: string
          last_name_key?: never
          phone_last4?: string
          updated_at?: never
        }
        Relationships: [
          {
            foreignKeyName: "employees_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      firm_admins: {
        Row: {
          created_at: string
          firm_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          firm_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          firm_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "firm_admins_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      firms: {
        Row: {
          created_at: string
          cutoff_time: string | null
          delivery_time: string | null
          id: string
          is_active: boolean
          logo_path: string | null
          name: string
          package_id: string
          qr_token: string
          quota: number
          short_code: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          cutoff_time?: string | null
          delivery_time?: string | null
          id?: string
          is_active?: boolean
          logo_path?: string | null
          name: string
          package_id: string
          qr_token?: string
          quota?: number
          short_code?: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          cutoff_time?: string | null
          delivery_time?: string | null
          id?: string
          is_active?: boolean
          logo_path?: string | null
          name?: string
          package_id?: string
          qr_token?: string
          quota?: number
          short_code?: string
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "firms_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "packages"
            referencedColumns: ["id"]
          },
        ]
      }
      landing_contacts: {
        Row: {
          email: string | null
          full_name: string
          id: string
          phone: string | null
          show_whatsapp: boolean
          sort: number
          title_i18n: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          email?: string | null
          full_name: string
          id?: string
          phone?: string | null
          show_whatsapp?: boolean
          sort?: number
          title_i18n?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          email?: string | null
          full_name?: string
          id?: string
          phone?: string | null
          show_whatsapp?: boolean
          sort?: number
          title_i18n?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      landing_featured: {
        Row: {
          dish_id: string | null
          id: string
          image_path: string | null
          sort: number
          subtitle_i18n: NonNullable<Json>
          title_i18n: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          dish_id?: string | null
          id?: string
          image_path?: string | null
          sort?: number
          subtitle_i18n?: NonNullable<Json>
          title_i18n?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          dish_id?: string | null
          id?: string
          image_path?: string | null
          sort?: number
          subtitle_i18n?: NonNullable<Json>
          title_i18n?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "landing_featured_dish_id_fkey"
            columns: ["dish_id"]
            isOneToOne: false
            referencedRelation: "dishes"
            referencedColumns: ["id"]
          },
        ]
      }
      landing_settings: {
        Row: {
          address: string | null
          content_changed_at: string | null
          id: boolean
          last_published_at: string | null
          map_url: string | null
          opening_hours_i18n: NonNullable<Json>
          published_content: Json | null
          show_client_logos: boolean
          slogan_i18n: NonNullable<Json>
          updated_at: string
          whatsapp_message_i18n: NonNullable<Json>
          whatsapp_phone: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          content_changed_at?: string | null
          id?: boolean
          last_published_at?: string | null
          map_url?: string | null
          opening_hours_i18n?: NonNullable<Json>
          published_content?: Json | null
          show_client_logos?: boolean
          slogan_i18n?: NonNullable<Json>
          updated_at?: string
          whatsapp_message_i18n?: NonNullable<Json>
          whatsapp_phone?: string | null
        }
        Update: {
          address?: string | null
          content_changed_at?: string | null
          id?: boolean
          last_published_at?: string | null
          map_url?: string | null
          opening_hours_i18n?: NonNullable<Json>
          published_content?: Json | null
          show_client_logos?: boolean
          slogan_i18n?: NonNullable<Json>
          updated_at?: string
          whatsapp_message_i18n?: NonNullable<Json>
          whatsapp_phone?: string | null
        }
        Relationships: []
      }
      landing_slides: {
        Row: {
          id: string
          image_path: string
          sort: number
          subtitle_i18n: NonNullable<Json>
          title_i18n: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          image_path: string
          sort?: number
          subtitle_i18n?: NonNullable<Json>
          title_i18n?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          id?: string
          image_path?: string
          sort?: number
          subtitle_i18n?: NonNullable<Json>
          title_i18n?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      login_attempts: {
        Row: {
          created_at: string
          firm_id: string | null
          id: number
          ip_hash: string | null
          last_name_key: string | null
          success: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          firm_id?: string | null
          id?: never
          ip_hash?: string | null
          last_name_key?: string | null
          success: boolean
        }
        Update: {
          created_at?: string
          firm_id?: string | null
          id?: never
          ip_hash?: string | null
          last_name_key?: string | null
          success?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "login_attempts_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_items: {
        Row: {
          category_id: number
          day: string
          dish_id: string
          id: string
          sort: number
          weekly_menu_id: string
        }
        ComputedFields: never
        Insert: {
          category_id: number
          day: string
          dish_id: string
          id?: string
          sort?: number
          weekly_menu_id: string
        }
        Update: {
          category_id?: number
          day?: string
          dish_id?: string
          id?: string
          sort?: number
          weekly_menu_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_items_dish_id_fkey"
            columns: ["dish_id"]
            isOneToOne: false
            referencedRelation: "dishes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_items_weekly_menu_id_fkey"
            columns: ["weekly_menu_id"]
            isOneToOne: false
            referencedRelation: "weekly_menus"
            referencedColumns: ["id"]
          },
        ]
      }
      package_rules: {
        Row: {
          category_id: number
          option_count: number
          package_id: string
          pick_count: number
        }
        ComputedFields: never
        Insert: {
          category_id: number
          option_count: number
          package_id: string
          pick_count?: number
        }
        Update: {
          category_id?: number
          option_count?: number
          package_id?: string
          pick_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "package_rules_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_rules_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "packages"
            referencedColumns: ["id"]
          },
        ]
      }
      packages: {
        Row: {
          cover_path: string | null
          created_at: string
          description_i18n: NonNullable<Json>
          id: string
          is_active: boolean
          name_i18n: NonNullable<Json>
          sort: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cover_path?: string | null
          created_at?: string
          description_i18n?: NonNullable<Json>
          id?: string
          is_active?: boolean
          name_i18n: NonNullable<Json>
          sort?: number
          updated_at?: string
        }
        Update: {
          cover_path?: string | null
          created_at?: string
          description_i18n?: NonNullable<Json>
          id?: string
          is_active?: boolean
          name_i18n?: NonNullable<Json>
          sort?: number
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          full_name: string | null
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name?: string | null
          role: string
          user_id: string
        }
        Update: {
          created_at?: string
          full_name?: string | null
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      selections: {
        Row: {
          category_id: number
          created_at: string
          day: string
          dish_id: string
          employee_id: string
          firm_id: string
          id: string
          package_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_id: number
          created_at?: string
          day: string
          dish_id: string
          employee_id: string
          firm_id: string
          id?: string
          package_id: string
          updated_at?: string
        }
        Update: {
          category_id?: number
          created_at?: string
          day?: string
          dish_id?: string
          employee_id?: string
          firm_id?: string
          id?: string
          package_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "selections_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "selections_dish_id_fkey"
            columns: ["dish_id"]
            isOneToOne: false
            referencedRelation: "dishes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "selections_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "selections_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      settings_audit: {
        Row: {
          action: string
          actor: string | null
          at: string
          changes: Json
          id: number
          row_key: string | null
          table_name: string
        }
        ComputedFields: never
        Insert: never
        Update: never
        Relationships: []
      }
      service_days: {
        Row: {
          day: string
          is_open: boolean
          note: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          day: string
          is_open: boolean
          note?: string | null
          updated_at?: string
        }
        Update: {
          day?: string
          is_open?: boolean
          note?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      tenant_settings: {
        Row: {
          default_cutoff_time: string
          default_workdays: number[]
          id: boolean
          kvkk_url: string | null
          login_lock_minutes: number
          login_max_attempts: number
          selection_retention_months: number
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          default_cutoff_time?: string
          default_workdays?: number[]
          id?: boolean
          kvkk_url?: string | null
          login_lock_minutes?: number
          login_max_attempts?: number
          selection_retention_months?: number
          timezone?: string
          updated_at?: string
        }
        Update: {
          default_cutoff_time?: string
          default_workdays?: number[]
          id?: boolean
          kvkk_url?: string | null
          login_lock_minutes?: number
          login_max_attempts?: number
          selection_retention_months?: number
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      weekly_menus: {
        Row: {
          created_at: string
          id: string
          package_id: string
          published_at: string | null
          status: string
          unpublished_at: string | null
          updated_at: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          package_id: string
          published_at?: string | null
          status?: string
          unpublished_at?: string | null
          updated_at?: string
          week_start: string
        }
        Update: {
          created_at?: string
          id?: string
          package_id?: string
          published_at?: string | null
          status?: string
          unpublished_at?: string | null
          updated_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "weekly_menus_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "packages"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      dish_last_used: {
        Row: {
          dish_id: string | null
          last_day: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "menu_items_dish_id_fkey"
            columns: ["dish_id"]
            isOneToOne: false
            referencedRelation: "dishes"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_last_selection: {
        Row: {
          employee_id: string | null
          firm_id: string | null
          last_selected_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "selections_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "selections_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_login_conflicts: {
        Row: {
          employee_count: number | null
          employee_ids: string[] | null
          firm_id: string | null
          last_name_key: string | null
          phone_last4: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "employees_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      admin_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          email: string
          firm_ids: string[]
          full_name: string | null
          last_sign_in_at: string | null
          pending: boolean
          role: string
          user_id: string
        }[]
      }
      anonymize_employee: { Args: { p_employee_id: string }; Returns: undefined }
      copy_week: {
        Args: { p_from_week: string; p_package_id: string; p_to_week: string }
        Returns: Json
      }
      daily_portions: {
        Args: { p_day: string }
        Returns: {
          category_id: number
          dish_id: string
          portions: number
        }[]
      }
      deactivate_dish: {
        Args: { p_dish_id: string; p_remove_from_menus: boolean }
        Returns: Json
      }
      dish_future_usage: {
        Args: { p_dish_id: string }
        Returns: {
          day: string
          locked: boolean
          package_id: string
          package_name_i18n: Json
          published: boolean
          selections: number
        }[]
      }
      effective_cutoff: { Args: { p_firm_id: string }; Returns: string }
      employee_login: {
        Args: {
          p_firm_slug: string
          p_last_name: string
          p_last4: string
          p_qr_token: string
          p_remember?: boolean
        }
        Returns: Json
      }
      employee_logout: { Args: { p_token: string }; Returns: Json }
      employee_select: {
        Args: {
          p_category_id: number
          p_day: string
          p_dish_id: string
          p_token: string
        }
        Returns: Json
      }
      employee_selection_impact: { Args: { p_employee_id: string }; Returns: number }
      employee_week: {
        Args: { p_token: string; p_week_start: string }
        Returns: Json
      }
      firm_code_login: { Args: { p_code: string }; Returns: Json }
      firm_login_info: { Args: { p_qr_token: string; p_slug: string }; Returns: Json }
      firm_participation: {
        Args: { p_day: string }
        Returns: {
          active_employees: number
          deadline: string
          firm_id: string
          selected_employees: number
        }[]
      }
      firm_selection_impact: { Args: { p_firm_id: string }; Returns: number }
      grant_admin: {
        Args: { p_email: string; p_firm_id?: string; p_full_name?: string; p_role: string }
        Returns: Json
      }
      import_employees: {
        Args: { p_dry_run?: boolean; p_firm_id: string; p_rows: Json }
        Returns: Json
      }
      is_i18n: { Args: { p: Json }; Returns: boolean }
      is_service_day: { Args: { p_day: string }; Returns: boolean }
      landing_content: { Args: Record<PropertyKey, never>; Returns: Json }
      landing_status: { Args: Record<PropertyKey, never>; Returns: Json }
      mark_landing_published: { Args: Record<PropertyKey, never>; Returns: string }
      menu_day_deadlines: {
        Args: { p_package_id: string; p_week_start: string }
        Returns: {
          day: string
          deadline: string
        }[]
      }
      menu_edit_deadline: {
        Args: { p_day: string; p_package_id: string }
        Returns: string
      }
      menu_item_selection_impact: { Args: { p_menu_item_id: string }; Returns: number }
      monthly_reconciliation: {
        Args: { p_firm_id: string; p_month: string }
        Returns: {
          active_employees: number
          day: string
          deadline: string
          is_closed: boolean
          not_selected: number
          selected_employees: number
        }[]
      }
      normalize_name: { Args: { p: string }; Returns: string }
      public_settings: { Args: Record<PropertyKey, never>; Returns: Json }
      print_firms: {
        Args: { p_day: string }
        Returns: {
          active_employees: number
          boxes: number
          deadline: string
          delivery_order: number
          delivery_time: string | null
          firm_id: string
          is_closed: boolean
          name: string
          slug: string
        }[]
      }
      print_portions: {
        Args: { p_day: string; p_firm_ids?: string[] }
        Returns: {
          allergens: string[]
          category_id: number
          category_key: string
          category_sort: number
          dish_id: string
          dish_name_i18n: Json
          firm_id: string
          portions: number
        }[]
      }
      print_selections: {
        Args: { p_day: string; p_firm_ids?: string[] }
        Returns: {
          delivery_order: number
          employee_id: string
          firm_id: string
          firm_name: string
          firm_seq: number
          firm_total: number
          first_name: string
          last_name: string
          picks: Json
        }[]
      }
      register_invited_admin: {
        Args: {
          p_actor: string
          p_firm_id: string | null
          p_full_name: string
          p_role: string
          p_user_id: string
        }
        Returns: undefined
      }
      remove_admin: { Args: { p_user_id: string }; Returns: undefined }
      revoke_firm_admin: { Args: { p_firm_id: string; p_user_id: string }; Returns: undefined }
      rotate_firm_qr: { Args: { p_firm_id: string }; Returns: Json }
      search_employees: {
        Args: { p_limit?: number; p_offset?: number; p_query: string }
        Returns: {
          anonymized_at: string
          created_at: string
          firm_id: string
          firm_name: string
          first_name: string
          id: string
          is_active: boolean
          last_name: string
          phone_last4: string
        }[]
      }
      selection_deadline: {
        Args: { p_day: string; p_firm_id: string }
        Returns: string
      }
      service_calendar: {
        Args: { p_month: string }
        Returns: { day: string; is_open: boolean; note: string | null; source: string }[]
      }
      service_day_selection_impact: { Args: { p_day: string }; Returns: number }
      set_firm_logo: {
        Args: { p_firm_id: string; p_key: string }
        Returns: undefined
      }
      sign_out_employee: { Args: { p_employee_id: string }; Returns: number }
      unused_images: {
        Args: Record<PropertyKey, never>
        Returns: {
          bucket_id: string
          bytes: number
          image_key: string
          last_created: string
          objects: number
        }[]
      }
      weekly_menu_selection_impact: {
        Args: { p_weekly_menu_id: string }
        Returns: {
          off_menu: number
          on_menu: number
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
