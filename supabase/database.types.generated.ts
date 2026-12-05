// Tipos de la migración local pendiente 00020 añadidos desde su contrato SQL.
// Tras aplicar esa migración en el entorno objetivo, regenerar con:
// pnpm exec supabase gen types typescript --linked --schema public > supabase/database.types.generated.ts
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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          metadata: Json
          tenant_id: string
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          metadata?: Json
          tenant_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          metadata?: Json
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_logs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_closures: {
        Row: {
          closed_by: string | null
          closing_rate_bcv_usd: number | null
          counted_summary: Json
          created_at: string
          diff_summary: Json
          expected_summary: Json
          id: string
          notes: string | null
          period_end: string
          period_start: string
          session_id: string | null
          tenant_id: string
          total_counted_usd: number
          total_diff_usd: number
          total_expected_usd: number
        }
        Insert: {
          closed_by?: string | null
          closing_rate_bcv_usd?: number | null
          counted_summary?: Json
          created_at?: string
          diff_summary?: Json
          expected_summary?: Json
          id?: string
          notes?: string | null
          period_end?: string
          period_start: string
          session_id?: string | null
          tenant_id: string
          total_counted_usd?: number
          total_diff_usd?: number
          total_expected_usd?: number
        }
        Update: {
          closed_by?: string | null
          closing_rate_bcv_usd?: number | null
          counted_summary?: Json
          created_at?: string
          diff_summary?: Json
          expected_summary?: Json
          id?: string
          notes?: string | null
          period_end?: string
          period_start?: string
          session_id?: string | null
          tenant_id?: string
          total_counted_usd?: number
          total_diff_usd?: number
          total_expected_usd?: number
        }
        Relationships: [
          {
            foreignKeyName: "cash_closures_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_closures_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_cash_closures_tenant_session"
            columns: ["tenant_id", "session_id"]
            isOneToOne: false
            referencedRelation: "cash_register_sessions"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      cash_register_sessions: {
        Row: {
          closed_at: string | null
          closed_by: string | null
          created_at: string
          id: string
          opened_at: string
          opened_by: string
          opening_cash_bs: number
          opening_cash_usd: number
          opening_rate_bcv_usd: number
          status: string
          tenant_id: string
        }
        Insert: {
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          id?: string
          opened_at?: string
          opened_by: string
          opening_cash_bs?: number
          opening_cash_usd?: number
          opening_rate_bcv_usd: number
          status?: string
          tenant_id: string
        }
        Update: {
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          id?: string
          opened_at?: string
          opened_by?: string
          opening_cash_bs?: number
          opening_cash_usd?: number
          opening_rate_bcv_usd?: number
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_register_sessions_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_register_sessions_opened_by_fkey"
            columns: ["opened_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_register_sessions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          address: string | null
          created_at: string
          credit_balance_usd: number
          credit_limit_usd: number
          document_id: string | null
          email: string | null
          id: string
          is_active: boolean
          name: string
          notes: string | null
          overpayment_balance_usd: number
          phone: string | null
          tenant_id: string
          updated_at: string
        }
        Insert: {
          address?: string | null
          created_at?: string
          credit_balance_usd?: number
          credit_limit_usd?: number
          document_id?: string | null
          email?: string | null
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          overpayment_balance_usd?: number
          phone?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          created_at?: string
          credit_balance_usd?: number
          credit_limit_usd?: number
          document_id?: string | null
          email?: string | null
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          overpayment_balance_usd?: number
          phone?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_note_items: {
        Row: {
          created_at: string
          delivery_note_id: string
          id: string
          line_total_usd: number
          product_id: string
          product_name_snapshot: string
          qty: number
          tenant_id: string
          unit_price_usd: number
          unit_snapshot: string
        }
        Insert: {
          created_at?: string
          delivery_note_id: string
          id?: string
          line_total_usd: number
          product_id: string
          product_name_snapshot: string
          qty: number
          tenant_id: string
          unit_price_usd: number
          unit_snapshot: string
        }
        Update: {
          created_at?: string
          delivery_note_id?: string
          id?: string
          line_total_usd?: number
          product_id?: string
          product_name_snapshot?: string
          qty?: number
          tenant_id?: string
          unit_price_usd?: number
          unit_snapshot?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_note_items_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_delivery_note_items_tenant_note"
            columns: ["tenant_id", "delivery_note_id"]
            isOneToOne: false
            referencedRelation: "delivery_notes"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "fk_delivery_note_items_tenant_product"
            columns: ["tenant_id", "product_id"]
            isOneToOne: false
            referencedRelation: "product_stock_alerts"
            referencedColumns: ["tenant_id", "product_id"]
          },
          {
            foreignKeyName: "fk_delivery_note_items_tenant_product"
            columns: ["tenant_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      delivery_note_refunds: {
        Row: {
          amount_original: number
          amount_usd_equivalent: number
          created_at: string
          created_by: string
          currency: string
          delivery_note_id: string
          exchange_rate_used: number
          id: string
          method: string
          reason: string
          session_id: string | null
          tenant_id: string
        }
        Insert: {
          amount_original: number
          amount_usd_equivalent: number
          created_at?: string
          created_by: string
          currency: string
          delivery_note_id: string
          exchange_rate_used: number
          id?: string
          method: string
          reason: string
          session_id?: string | null
          tenant_id: string
        }
        Update: {
          amount_original?: number
          amount_usd_equivalent?: number
          created_at?: string
          created_by?: string
          currency?: string
          delivery_note_id?: string
          exchange_rate_used?: number
          id?: string
          method?: string
          reason?: string
          session_id?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_note_refunds_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_note_refunds_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_delivery_note_refunds_tenant_note"
            columns: ["tenant_id", "delivery_note_id"]
            isOneToOne: false
            referencedRelation: "delivery_notes"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "fk_delivery_note_refunds_tenant_session"
            columns: ["tenant_id", "session_id"]
            isOneToOne: false
            referencedRelation: "cash_register_sessions"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      delivery_notes: {
        Row: {
          change_amount_original: number
          change_currency: string | null
          change_exchange_rate_used: number | null
          change_usd: number
          correlative_number: number
          created_at: string
          created_by: string | null
          credit_added_usd: number
          customer_id: string | null
          id: string
          iva_rate: number
          iva_usd: number
          notes: string | null
          overpayment_added_usd: number
          paid_usd: number
          rate_bcv_usd: number | null
          rate_euro: number | null
          rate_usdt: number | null
          session_id: string | null
          status: string
          subtotal_usd: number
          tenant_id: string
          total_usd: number
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          change_amount_original?: number
          change_currency?: string | null
          change_exchange_rate_used?: number | null
          change_usd?: number
          correlative_number: number
          created_at?: string
          created_by?: string | null
          credit_added_usd?: number
          customer_id?: string | null
          id?: string
          iva_rate?: number
          iva_usd?: number
          notes?: string | null
          overpayment_added_usd?: number
          paid_usd?: number
          rate_bcv_usd?: number | null
          rate_euro?: number | null
          rate_usdt?: number | null
          session_id?: string | null
          status?: string
          subtotal_usd?: number
          tenant_id: string
          total_usd?: number
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          change_amount_original?: number
          change_currency?: string | null
          change_exchange_rate_used?: number | null
          change_usd?: number
          correlative_number?: number
          created_at?: string
          created_by?: string | null
          credit_added_usd?: number
          customer_id?: string | null
          id?: string
          iva_rate?: number
          iva_usd?: number
          notes?: string | null
          overpayment_added_usd?: number
          paid_usd?: number
          rate_bcv_usd?: number | null
          rate_euro?: number | null
          rate_usdt?: number | null
          session_id?: string | null
          status?: string
          subtotal_usd?: number
          tenant_id?: string
          total_usd?: number
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_notes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_notes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_notes_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_delivery_notes_tenant_customer"
            columns: ["tenant_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customer_purchase_history"
            referencedColumns: ["tenant_id", "customer_id"]
          },
          {
            foreignKeyName: "fk_delivery_notes_tenant_customer"
            columns: ["tenant_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customer_purchase_summary"
            referencedColumns: ["tenant_id", "customer_id"]
          },
          {
            foreignKeyName: "fk_delivery_notes_tenant_customer"
            columns: ["tenant_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "fk_delivery_notes_tenant_session"
            columns: ["tenant_id", "session_id"]
            isOneToOne: false
            referencedRelation: "cash_register_sessions"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      exchange_rates: {
        Row: {
          created_at: string
          created_by: string | null
          currency_code: string
          id: string
          rate_value: number
          source_note: string | null
          tenant_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          currency_code: string
          id?: string
          rate_value: number
          source_note?: string | null
          tenant_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          currency_code?: string
          id?: string
          rate_value?: number
          source_note?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exchange_rates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exchange_rates_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      official_exchange_rates: {
        Row: {
          captured_at: string
          created_at: string
          currency_code: string
          effective_date: string
          id: string
          is_correction: boolean
          provider_id: string
          rate_value: number
          revision: number
          source_label: string
          supersedes_id: string | null
        }
        Insert: {
          captured_at: string
          created_at?: string
          currency_code: string
          effective_date: string
          id?: string
          is_correction?: boolean
          provider_id: string
          rate_value: number
          revision?: number
          source_label: string
          supersedes_id?: string | null
        }
        Update: {
          captured_at?: string
          created_at?: string
          currency_code?: string
          effective_date?: string
          id?: string
          is_correction?: boolean
          provider_id?: string
          rate_value?: number
          revision?: number
          source_label?: string
          supersedes_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "official_exchange_rates_supersedes_id_fkey"
            columns: ["supersedes_id"]
            isOneToOne: false
            referencedRelation: "official_exchange_rates"
            referencedColumns: ["id"]
          },
        ]
      }
      official_rate_sync_state: {
        Row: {
          last_attempt_at: string
          last_effective_date: string | null
          last_error: string | null
          last_status: string
          last_success_at: string | null
          provider_id: string
          source_label: string
          updated_at: string
        }
        Insert: {
          last_attempt_at?: string
          last_effective_date?: string | null
          last_error?: string | null
          last_status: string
          last_success_at?: string | null
          provider_id: string
          source_label: string
          updated_at?: string
        }
        Update: {
          last_attempt_at?: string
          last_effective_date?: string | null
          last_error?: string | null
          last_status?: string
          last_success_at?: string | null
          provider_id?: string
          source_label?: string
          updated_at?: string
        }
        Relationships: []
      }
      official_rate_manual_sync_attempts: {
        Row: { attempted_at: string }
        Insert: { attempted_at?: string }
        Update: { attempted_at?: string }
        Relationships: []
      }
      inventory_movements: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          movement_type: string
          notes: string | null
          product_id: string
          qty_delta: number
          reference_id: string | null
          reference_type: string | null
          stock_after: number
          stock_before: number
          supplier_id: string | null
          tenant_id: string
          unit_cost_usd: number | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          movement_type: string
          notes?: string | null
          product_id: string
          qty_delta: number
          reference_id?: string | null
          reference_type?: string | null
          stock_after: number
          stock_before: number
          supplier_id?: string | null
          tenant_id: string
          unit_cost_usd?: number | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          movement_type?: string
          notes?: string | null
          product_id?: string
          qty_delta?: number
          reference_id?: string | null
          reference_type?: string | null
          stock_after?: number
          stock_before?: number
          supplier_id?: string | null
          tenant_id?: string
          unit_cost_usd?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_inventory_movements_tenant_product"
            columns: ["tenant_id", "product_id"]
            isOneToOne: false
            referencedRelation: "product_stock_alerts"
            referencedColumns: ["tenant_id", "product_id"]
          },
          {
            foreignKeyName: "fk_inventory_movements_tenant_product"
            columns: ["tenant_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "fk_inventory_movements_tenant_supplier"
            columns: ["tenant_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "inventory_movements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount_original: number
          amount_usd_equivalent: number
          created_at: string
          created_by: string | null
          currency: string
          customer_id: string | null
          delivery_note_id: string | null
          exchange_rate_used: number
          id: string
          is_voided: boolean
          method: string
          payment_kind: string
          reference_code: string | null
          session_id: string | null
          tenant_id: string
        }
        Insert: {
          amount_original: number
          amount_usd_equivalent: number
          created_at?: string
          created_by?: string | null
          currency: string
          customer_id?: string | null
          delivery_note_id?: string | null
          exchange_rate_used?: number
          id?: string
          is_voided?: boolean
          method: string
          payment_kind?: string
          reference_code?: string | null
          session_id?: string | null
          tenant_id: string
        }
        Update: {
          amount_original?: number
          amount_usd_equivalent?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          customer_id?: string | null
          delivery_note_id?: string | null
          exchange_rate_used?: number
          id?: string
          is_voided?: boolean
          method?: string
          payment_kind?: string
          reference_code?: string | null
          session_id?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_payments_tenant_customer"
            columns: ["tenant_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customer_purchase_history"
            referencedColumns: ["tenant_id", "customer_id"]
          },
          {
            foreignKeyName: "fk_payments_tenant_customer"
            columns: ["tenant_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customer_purchase_summary"
            referencedColumns: ["tenant_id", "customer_id"]
          },
          {
            foreignKeyName: "fk_payments_tenant_customer"
            columns: ["tenant_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "fk_payments_tenant_delivery_note"
            columns: ["tenant_id", "delivery_note_id"]
            isOneToOne: false
            referencedRelation: "delivery_notes"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "fk_payments_tenant_session"
            columns: ["tenant_id", "session_id"]
            isOneToOne: false
            referencedRelation: "cash_register_sessions"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_billing_options: {
        Row: {
          billing_period: string
          created_at: string
          currency_code: string
          duration_months: number
          id: string
          is_active: boolean
          plan_id: string
          price_amount: number
          updated_at: string
        }
        Insert: {
          billing_period: string
          created_at?: string
          currency_code: string
          duration_months: number
          id?: string
          is_active?: boolean
          plan_id: string
          price_amount: number
          updated_at?: string
        }
        Update: {
          billing_period?: string
          created_at?: string
          currency_code?: string
          duration_months?: number
          id?: string
          is_active?: boolean
          plan_id?: string
          price_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_billing_options_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plans: {
        Row: {
          code: string
          created_at: string
          description: string | null
          features: Json
          id: string
          is_active: boolean
          max_users: number
          name: string
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          features?: Json
          id?: string
          is_active?: boolean
          max_users: number
          name: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          features?: Json
          id?: string
          is_active?: boolean
          max_users?: number
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      platform_admins: {
        Row: {
          created_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      platform_audit_logs: {
        Row: {
          action: string
          admin_user_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          metadata: Json
          tenant_id: string | null
        }
        Insert: {
          action: string
          admin_user_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          metadata?: Json
          tenant_id?: string | null
        }
        Update: {
          action?: string
          admin_user_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          metadata?: Json
          tenant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "platform_audit_logs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      product_categories: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          tenant_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_categories_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          category_id: string | null
          cost_usd: number
          created_at: string
          id: string
          is_active: boolean
          min_stock_alert: number
          name: string
          price_usd: number
          quantity_decimals: number
          sku: string | null
          stock_qty: number
          tenant_id: string
          unit: string
          updated_at: string
        }
        Insert: {
          category_id?: string | null
          cost_usd?: number
          created_at?: string
          id?: string
          is_active?: boolean
          min_stock_alert?: number
          name: string
          price_usd?: number
          quantity_decimals?: number
          sku?: string | null
          stock_qty?: number
          tenant_id: string
          unit?: string
          updated_at?: string
        }
        Update: {
          category_id?: string | null
          cost_usd?: number
          created_at?: string
          id?: string
          is_active?: boolean
          min_stock_alert?: number
          name?: string
          price_usd?: number
          quantity_decimals?: number
          sku?: string | null
          stock_qty?: number
          tenant_id?: string
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_products_tenant_category"
            columns: ["tenant_id", "category_id"]
            isOneToOne: false
            referencedRelation: "product_categories"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "products_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      suppliers: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          notes: string | null
          phone: string | null
          rif_or_id: string | null
          tenant_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          phone?: string | null
          rif_or_id?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          phone?: string | null
          rif_or_id?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "suppliers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_invitations: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          activation_mode: string | null
          created_at: string
          delivery_channel: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          revoked_at: string | null
          role: string
          status: string
          tenant_id: string
          token_hash: string
          updated_at: string
        }
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          activation_mode?: string | null
          created_at?: string
          delivery_channel?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          revoked_at?: string | null
          role: string
          status?: string
          tenant_id: string
          token_hash: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          activation_mode?: string | null
          created_at?: string
          delivery_channel?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          revoked_at?: string | null
          role?: string
          status?: string
          tenant_id?: string
          token_hash?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_invitations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_memberships: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          role: string
          tenant_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          role?: string
          tenant_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          role?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_memberships_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_sequences: {
        Row: {
          last_delivery_note_number: number
          tenant_id: string
          updated_at: string
        }
        Insert: {
          last_delivery_note_number?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          last_delivery_note_number?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_sequences_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_subscriptions: {
        Row: {
          assigned_by: string | null
          billing_duration_months_snapshot: number
          billing_option_id: string
          billing_period_snapshot: string
          created_at: string
          currency_code_snapshot: string
          expires_at: string | null
          features_snapshot: Json
          id: string
          is_current: boolean
          max_users_snapshot: number
          notes: string | null
          plan_code_snapshot: string
          plan_id: string
          plan_name_snapshot: string
          price_amount_snapshot: number
          starts_at: string
          status: string
          tenant_id: string
          updated_at: string
        }
        Insert: {
          assigned_by?: string | null
          billing_duration_months_snapshot: number
          billing_option_id: string
          billing_period_snapshot: string
          created_at?: string
          currency_code_snapshot: string
          expires_at?: string | null
          features_snapshot: Json
          id?: string
          is_current?: boolean
          max_users_snapshot: number
          notes?: string | null
          plan_code_snapshot: string
          plan_id: string
          plan_name_snapshot: string
          price_amount_snapshot: number
          starts_at?: string
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          assigned_by?: string | null
          billing_duration_months_snapshot?: number
          billing_option_id?: string
          billing_period_snapshot?: string
          created_at?: string
          currency_code_snapshot?: string
          expires_at?: string | null
          features_snapshot?: Json
          id?: string
          is_current?: boolean
          max_users_snapshot?: number
          notes?: string | null
          plan_code_snapshot?: string
          plan_id?: string
          plan_name_snapshot?: string
          price_amount_snapshot?: number
          starts_at?: string
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_subscriptions_billing_option_id_fkey"
            columns: ["billing_option_id"]
            isOneToOne: false
            referencedRelation: "plan_billing_options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_subscriptions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenants: {
        Row: {
          created_at: string
          default_iva: number
          id: string
          is_active: boolean
          name: string
          provisioning_idempotency_key: string | null
          rif: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          default_iva?: number
          id?: string
          is_active?: boolean
          name: string
          provisioning_idempotency_key?: string | null
          rif?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          default_iva?: number
          id?: string
          is_active?: boolean
          name?: string
          provisioning_idempotency_key?: string | null
          rif?: string | null
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      current_exchange_rates: {
        Row: {
          created_at: string | null
          created_by: string | null
          currency_code: string | null
          id: string | null
          rate_value: number | null
          source_note: string | null
          tenant_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exchange_rates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exchange_rates_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_product_purchase_summary: {
        Row: {
          customer_id: string | null
          first_purchase_at: string | null
          last_purchase_at: string | null
          product_id: string | null
          product_name: string | null
          purchase_count: number | null
          tenant_id: string | null
          total_quantity: number | null
          total_spent_usd: number | null
          unit: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_notes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_delivery_notes_tenant_customer"
            columns: ["tenant_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customer_purchase_history"
            referencedColumns: ["tenant_id", "customer_id"]
          },
          {
            foreignKeyName: "fk_delivery_notes_tenant_customer"
            columns: ["tenant_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customer_purchase_summary"
            referencedColumns: ["tenant_id", "customer_id"]
          },
          {
            foreignKeyName: "fk_delivery_notes_tenant_customer"
            columns: ["tenant_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      customer_purchase_history: {
        Row: {
          change_usd: number | null
          correlative_number: number | null
          created_at: string | null
          customer_id: string | null
          customer_name: string | null
          delivery_note_id: string | null
          item_count: number | null
          items: Json | null
          iva_rate: number | null
          iva_usd: number | null
          notes: string | null
          paid_usd: number | null
          refunds: Json | null
          status: string | null
          subtotal_usd: number | null
          tenant_id: string | null
          total_refunded_usd: number | null
          total_usd: number | null
          void_reason: string | null
          voided_at: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_purchase_summary: {
        Row: {
          average_ticket_usd: number | null
          completed_purchases: number | null
          customer_id: string | null
          customer_name: string | null
          customer_since: string | null
          document_id: string | null
          first_purchase_at: string | null
          is_active: boolean | null
          last_purchase_at: string | null
          tenant_id: string | null
          total_refunded_usd: number | null
          total_spent_usd: number | null
          voided_purchases: number | null
          voided_sales_total_usd: number | null
        }
        Relationships: [
          {
            foreignKeyName: "customers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      product_stock_alerts: {
        Row: {
          min_stock_alert: number | null
          missing_quantity: number | null
          name: string | null
          product_id: string | null
          quantity_decimals: number | null
          sku: string | null
          stock_qty: number | null
          tenant_id: string | null
          unit: string | null
          updated_at: string | null
        }
        Insert: {
          min_stock_alert?: number | null
          missing_quantity?: never
          name?: string | null
          product_id?: string | null
          quantity_decimals?: number | null
          sku?: string | null
          stock_qty?: number | null
          tenant_id?: string | null
          unit?: string | null
          updated_at?: string | null
        }
        Update: {
          min_stock_alert?: number | null
          missing_quantity?: never
          name?: string | null
          product_id?: string | null
          quantity_decimals?: number | null
          sku?: string | null
          stock_qty?: number | null
          tenant_id?: string | null
          unit?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      v_latest_exchange_rates: {
        Row: {
          created_at: string | null
          created_by: string | null
          currency_code: string | null
          id: string | null
          rate_value: number | null
          source_note: string | null
          tenant_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exchange_rates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exchange_rates_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      v_latest_official_exchange_rates: {
        Row: {
          captured_at: string | null
          created_at: string | null
          currency_code: string | null
          effective_date: string | null
          id: string | null
          is_correction: boolean | null
          provider_id: string | null
          rate_value: number | null
          revision: number | null
          source_label: string | null
          supersedes_id: string | null
        }
        Relationships: []
      }
      v_official_rate_sync_status: {
        Row: {
          last_attempt_at: string | null
          last_effective_date: string | null
          last_status: string | null
          last_success_at: string | null
          provider_id: string | null
          source_label: string | null
          updated_at: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      _get_tenant_effective_entitlements: {
        Args: { p_tenant_id: string }
        Returns: {
          features: Json
          max_users: number
          subscription_id: string
        }[]
      }
      accept_tenant_invitation: {
        Args: {
          p_activation_mode?: string
          p_full_name?: string | null
          p_tenant_id?: string | null
          p_token: string
        }
        Returns: string
      }
      add_tenant_member: {
        Args: { p_role: string; p_tenant_id: string; p_user_id: string }
        Returns: string
      }
      assert_tenant_feature_access: {
        Args: { p_feature_key?: string; p_tenant_id: string }
        Returns: undefined
      }
      close_cash_register: {
        Args: {
          p_closing_rate_bcv_usd: number
          p_counted_summary: Json
          p_notes?: string
          p_session_id: string
          p_tenant_id: string
        }
        Returns: string
      }
      create_customer: {
        Args: {
          p_address?: string
          p_document_id?: string
          p_email?: string
          p_name: string
          p_notes?: string
          p_phone?: string
          p_tenant_id: string
        }
        Returns: string
      }
      create_delivery_note: {
        Args: {
          p_customer_id?: string
          p_items?: Json
          p_iva_rate?: number
          p_notes?: string
          p_payments?: Json
          p_rate_bcv_usd?: number
          p_rate_euro?: number
          p_rate_usdt?: number
          p_tenant_id: string
        }
        Returns: string
      }
      create_product: {
        Args: {
          p_category_id?: string | null
          p_cost_usd?: number
          p_min_stock_alert?: number
          p_name: string
          p_price_usd?: number
          p_quantity_decimals?: number
          p_sku?: string
          p_tenant_id: string
          p_unit?: string
        }
        Returns: string
      }
      create_product_category: {
        Args: {
          p_description?: string | null
          p_name: string
          p_tenant_id: string
        }
        Returns: string
      }
      delete_product_category: {
        Args: {
          p_category_id: string
          p_tenant_id: string
        }
        Returns: undefined
      }
      get_commercial_report: {
        Args: {
          p_from?: string | null
          p_tenant_id: string
          p_to?: string | null
          p_top_limit?: number
        }
        Returns: Json
      }
      create_supplier: {
        Args: {
          p_name: string
          p_notes?: string
          p_phone?: string
          p_rif_or_id?: string
          p_tenant_id: string
        }
        Returns: string
      }
      create_tenant: {
        Args: { p_default_iva?: number; p_name: string; p_rif?: string }
        Returns: string
      }
      get_tenant_members: {
        Args: { p_tenant_id: string }
        Returns: {
          email: string
          full_name: string
          is_active: boolean
          joined_at: string
          membership_id: string
          role: string
          user_id: string
        }[]
      }
      has_tenant_role: {
        Args: { p_roles: string[]; p_tenant_id: string }
        Returns: boolean
      }
      is_platform_admin: { Args: never; Returns: boolean }
      is_tenant_member: { Args: { p_tenant_id: string }; Returns: boolean }
      jsonb_object_length: { Args: { p_json: Json }; Returns: number }
      next_delivery_note_number: {
        Args: { p_tenant_id: string }
        Returns: number
      }
      open_cash_register: {
        Args: {
          p_opening_cash_bs: number
          p_opening_cash_usd: number
          p_opening_rate_bcv_usd: number
          p_tenant_id: string
        }
        Returns: string
      }
      platform_assign_subscription: {
        Args: {
          p_billing_option_id: string
          p_notes?: string
          p_starts_at?: string
          p_tenant_id: string
        }
        Returns: string
      }
      platform_create_billing_option: {
        Args: {
          p_billing_period: string
          p_currency_code: string
          p_plan_id: string
          p_price_amount: number
        }
        Returns: string
      }
      platform_create_plan: {
        Args: {
          p_code: string
          p_description: string
          p_features?: Json
          p_max_users: number
          p_name: string
        }
        Returns: string
      }
      platform_create_tenant: {
        Args: {
          p_billing_option_id: string
          p_default_iva?: number
          p_idempotency_key?: string
          p_name: string
          p_notes?: string
          p_owner_email: string
          p_rif?: string
          p_starts_at?: string
        }
        Returns: string
      }
      platform_replace_subscription: {
        Args: {
          p_billing_option_id: string
          p_mode?: string
          p_notes?: string | null
          p_tenant_id: string
        }
        Returns: string
      }
      platform_set_billing_option_active: {
        Args: { p_is_active: boolean; p_option_id: string }
        Returns: string
      }
      platform_set_plan_active: {
        Args: { p_is_active: boolean; p_plan_id: string }
        Returns: string
      }
      platform_set_subscription_status: {
        Args: { p_new_status: string; p_reason?: string; p_tenant_id: string }
        Returns: string
      }
      platform_set_tenant_active: {
        Args: { p_is_active: boolean; p_reason?: string | null; p_tenant_id: string }
        Returns: string
      }
      platform_update_billing_option: {
        Args: {
          p_currency_code: string
          p_option_id: string
          p_price_amount: number
        }
        Returns: string
      }
      platform_update_plan: {
        Args: {
          p_description: string
          p_features: Json
          p_max_users: number
          p_name: string
          p_plan_id: string
        }
        Returns: string
      }
      register_customer_payment: {
        Args: {
          p_amount_original: number
          p_currency: string
          p_customer_id: string
          p_exchange_rate_used?: number
          p_method: string
          p_reference_code?: string
          p_tenant_id: string
        }
        Returns: string
      }
      register_delivery_note_refund: {
        Args: {
          p_amount_original: number
          p_currency: string
          p_delivery_note_id: string
          p_exchange_rate_used: number
          p_method: string
          p_reason: string
          p_tenant_id: string
        }
        Returns: string
      }
      register_exchange_rate: {
        Args: {
          p_currency_code: string
          p_rate_value: number
          p_source_note?: string
          p_tenant_id: string
        }
        Returns: string
      }
      record_official_rate_sync_failure: {
        Args: {
          p_error_message: string
          p_provider_id: string
          p_source_label: string
        }
        Returns: undefined
      }
      reserve_official_rate_sync_attempt: {
        Args: { p_reserve?: boolean }
        Returns: Json
      }
      sync_official_exchange_rates: {
        Args: {
          p_captured_at: string
          p_effective_date: string
          p_provider_id: string
          p_rate_bcv_usd: number
          p_rate_euro: number
          p_source_label: string
        }
        Returns: Json
      }
      register_inventory_movement: {
        Args: {
          p_movement_type: string
          p_notes?: string
          p_product_id: string
          p_qty: number
          p_supplier_id?: string
          p_tenant_id: string
          p_unit_cost_usd?: number
        }
        Returns: string
      }
      set_customer_active: {
        Args: {
          p_customer_id: string
          p_is_active: boolean
          p_tenant_id: string
        }
        Returns: string
      }
      set_product_active: {
        Args: {
          p_is_active: boolean
          p_product_id: string
          p_tenant_id: string
        }
        Returns: string
      }
      set_supplier_active: {
        Args: {
          p_is_active: boolean
          p_supplier_id: string
          p_tenant_id: string
        }
        Returns: string
      }
      set_tenant_member_active: {
        Args: {
          p_is_active: boolean
          p_membership_id: string
          p_tenant_id: string
        }
        Returns: string
      }
      tenant_has_feature: {
        Args: { p_feature_key: string; p_tenant_id: string }
        Returns: boolean
      }
      create_tenant_invitation: {
        Args: {
          p_delivery_channel?: string
          p_email: string
          p_expires_in_days?: number
          p_role: string
          p_tenant_id: string
        }
        Returns: Json
      }
      get_my_invitation_activation_status: {
        Args: { p_tenant_id?: string | null; p_token: string }
        Returns: Json
      }
      inspect_tenant_invitation: {
        Args: {
          p_client_key?: string | null
          p_code: string
          p_tenant_id?: string | null
        }
        Returns: Json
      }
      reject_tenant_invitation: {
        Args: { p_invitation_id: string }
        Returns: string
      }
      revoke_tenant_invitation: {
        Args: { p_invitation_id: string; p_tenant_id: string }
        Returns: string
      }
      transfer_tenant_ownership: {
        Args: { p_new_owner_user_id: string; p_tenant_id: string }
        Returns: string
      }
      update_my_profile: {
        Args: { p_full_name: string }
        Returns: string
      }
      update_customer: {
        Args: {
          p_address: string
          p_customer_id: string
          p_document_id: string
          p_email: string
          p_name: string
          p_notes: string
          p_phone: string
          p_tenant_id: string
        }
        Returns: string
      }
      update_product: {
        Args: {
          p_category_id?: string | null
          p_cost_usd: number
          p_min_stock_alert: number
          p_name: string
          p_price_usd: number
          p_product_id: string
          p_quantity_decimals: number
          p_sku: string
          p_tenant_id: string
          p_unit: string
        }
        Returns: string
      }
      update_product_category: {
        Args: {
          p_category_id: string
          p_description?: string | null
          p_name: string
          p_tenant_id: string
        }
        Returns: string
      }
      update_supplier: {
        Args: {
          p_name: string
          p_notes: string
          p_phone: string
          p_rif_or_id: string
          p_supplier_id: string
          p_tenant_id: string
        }
        Returns: string
      }
      update_tenant_member_role: {
        Args: {
          p_membership_id: string
          p_new_role: string
          p_tenant_id: string
        }
        Returns: string
      }
      update_tenant_settings: {
        Args: {
          p_default_iva: number
          p_name: string
          p_rif: string
          p_tenant_id: string
        }
        Returns: string
      }
      void_delivery_note: {
        Args: {
          p_delivery_note_id: string
          p_tenant_id: string
          p_void_reason: string
        }
        Returns: undefined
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
