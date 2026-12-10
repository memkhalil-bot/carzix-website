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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      carzix_employees: {
        Row: {
          id: string
          employee_number: string
          full_name: string
          email: string
          phone: string
          job_title: string
          department: string
          role: string
          permissions: string[]
          status: string
          created_at: string
          updated_at: string
          created_by: string
        }
        Insert: {
          id?: string
          employee_number: string
          full_name: string
          email: string
          phone?: string
          job_title?: string
          department?: string
          role: string
          permissions?: string[]
          status?: string
          created_at?: string
          updated_at?: string
          created_by?: string
        }
        Update: {
          id?: string
          employee_number?: string
          full_name?: string
          email?: string
          phone?: string
          job_title?: string
          department?: string
          role?: string
          permissions?: string[]
          status?: string
          created_at?: string
          updated_at?: string
          created_by?: string
        }
        Relationships: []
      }
      invoice_payment_claims: {
        Row: {
          id: string
          invoice_id: string
          installment_id: string | null
          amount: number
          currency: string
          payment_date: string
          method: string
          reference: string | null
          notes: string | null
          received_by: string | null
          evidence_path: string | null
          status: string
          submitted_by: string
          submitted_at: string
          reviewed_by: string | null
          reviewed_at: string | null
          review_note: string | null
          payment_id: string | null
        }
        Insert: {
          id: string
          invoice_id: string
          installment_id: string | null
          amount: number
          currency: string
          payment_date: string
          method: string
          reference: string | null
          notes: string | null
          received_by: string | null
          evidence_path: string | null
          status: string
          submitted_by: string
          submitted_at: string
          reviewed_by: string | null
          reviewed_at: string | null
          review_note: string | null
          payment_id: string | null
        }
        Update: {
          id?: string
          invoice_id?: string
          installment_id?: string | null
          amount?: number
          currency?: string
          payment_date?: string
          method?: string
          reference?: string | null
          notes?: string | null
          received_by?: string | null
          evidence_path?: string | null
          status?: string
          submitted_by?: string
          submitted_at?: string
          reviewed_by?: string | null
          reviewed_at?: string | null
          review_note?: string | null
          payment_id?: string | null
        }
        Relationships: []
      }
      company_settings: {
        Row: {
          id: boolean
          legal_name_en: string
          legal_name_ar: string
          commercial_registration: string
          address: string
          email: string
          phone: string
          bank_name: string
          iban: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          legal_name_en?: string
          legal_name_ar?: string
          commercial_registration?: string
          address?: string
          email?: string
          phone?: string
          bank_name?: string
          iban?: string
          updated_at?: string
        }
        Update: {
          id?: boolean
          legal_name_en?: string
          legal_name_ar?: string
          commercial_registration?: string
          address?: string
          email?: string
          phone?: string
          bank_name?: string
          iban?: string
          updated_at?: string
        }
        Relationships: []
      }
      activity_log: {
        Row: {
          action: string
          admin_email: string | null
          admin_user_id: string | null
          created_at: string
          description: string | null
          entity_id: string | null
          entity_type: string | null
          id: string
          metadata: Json | null
        }
        ComputedFields: never
        Insert: {
          action: string
          admin_email?: string | null
          admin_user_id?: string | null
          created_at?: string
          description?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          metadata?: Json | null
        }
        Update: {
          action?: string
          admin_email?: string | null
          admin_user_id?: string | null
          created_at?: string
          description?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          metadata?: Json | null
        }
        Relationships: []
      }
      advisory_sessions: {
        Row: {
          assessment_id: string | null
          company: string | null
          created_at: string | null
          duration_minutes: number | null
          founder_email: string
          founder_name: string
          id: string
          meeting_link: string | null
          meeting_method: string | null
          notes: string | null
          payment_status: string | null
          previous_status: string | null
          risk_level: string | null
          scheduled_at: string | null
          session_type: string | null
          session_value: number | null
          source_booking_id: string | null
          status: string | null
          updated_at: string | null
          updated_by: string | null
          workflow_status: string | null
        }
        ComputedFields: never
        Insert: {
          assessment_id?: string | null
          company?: string | null
          created_at?: string | null
          duration_minutes?: number | null
          founder_email: string
          founder_name: string
          id?: string
          meeting_link?: string | null
          meeting_method?: string | null
          notes?: string | null
          payment_status?: string | null
          previous_status?: string | null
          risk_level?: string | null
          scheduled_at?: string | null
          session_type?: string | null
          session_value?: number | null
          source_booking_id?: string | null
          status?: string | null
          updated_at?: string | null
          updated_by?: string | null
          workflow_status?: string | null
        }
        Update: {
          assessment_id?: string | null
          company?: string | null
          created_at?: string | null
          duration_minutes?: number | null
          founder_email?: string
          founder_name?: string
          id?: string
          meeting_link?: string | null
          meeting_method?: string | null
          notes?: string | null
          payment_status?: string | null
          previous_status?: string | null
          risk_level?: string | null
          scheduled_at?: string | null
          session_type?: string | null
          session_value?: number | null
          source_booking_id?: string | null
          status?: string | null
          updated_at?: string | null
          updated_by?: string | null
          workflow_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "advisory_sessions_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "founder_assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_events: {
        Row: {
          category: string | null
          created_at: string
          event_name: string
          id: string
          metadata: Json | null
          pathname: string | null
          product_id: string | null
          product_name: string | null
          source: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          event_name: string
          id?: string
          metadata?: Json | null
          pathname?: string | null
          product_id?: string | null
          product_name?: string | null
          source?: string | null
        }
        Update: {
          category?: string | null
          created_at?: string
          event_name?: string
          id?: string
          metadata?: Json | null
          pathname?: string | null
          product_id?: string | null
          product_name?: string | null
          source?: string | null
        }
        Relationships: []
      }
      autopsy_reports: {
        Row: {
          advisor_notes: string | null
          assessment_id: string | null
          blind_spots: string[] | null
          company: string | null
          created_at: string | null
          executive_summary: string | null
          failure_mode: string | null
          founder_email: string | null
          founder_name: string
          id: string
          recovery_path: string | null
          risk_score: number | null
          root_causes: string | null
          status: string | null
          timeline_to_collapse: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          advisor_notes?: string | null
          assessment_id?: string | null
          blind_spots?: string[] | null
          company?: string | null
          created_at?: string | null
          executive_summary?: string | null
          failure_mode?: string | null
          founder_email?: string | null
          founder_name: string
          id?: string
          recovery_path?: string | null
          risk_score?: number | null
          root_causes?: string | null
          status?: string | null
          timeline_to_collapse?: string | null
          updated_at?: string | null
        }
        Update: {
          advisor_notes?: string | null
          assessment_id?: string | null
          blind_spots?: string[] | null
          company?: string | null
          created_at?: string | null
          executive_summary?: string | null
          failure_mode?: string | null
          founder_email?: string | null
          founder_name?: string
          id?: string
          recovery_path?: string | null
          risk_score?: number | null
          root_causes?: string | null
          status?: string | null
          timeline_to_collapse?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "autopsy_reports_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "founder_assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_requests: {
        Row: {
          admin_notes: string | null
          company: string | null
          confirmed_date: string | null
          confirmed_time: string | null
          converted_session_id: string | null
          country: string
          created_at: string
          description: string
          discount_value: number | null
          email: string
          final_price: number | null
          full_name: string
          id: string
          meeting_link: string | null
          meeting_method: string | null
          original_price: number | null
          payment_status: string | null
          phone: string
          preferred_date: string | null
          preferred_time: string | null
          previous_status: string | null
          promo_code: string | null
          promo_code_id: string | null
          scheduled_at: string | null
          session_type: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          company?: string | null
          confirmed_date?: string | null
          confirmed_time?: string | null
          converted_session_id?: string | null
          country: string
          created_at?: string
          description: string
          discount_value?: number | null
          email: string
          final_price?: number | null
          full_name: string
          id?: string
          meeting_link?: string | null
          meeting_method?: string | null
          original_price?: number | null
          payment_status?: string | null
          phone: string
          preferred_date?: string | null
          preferred_time?: string | null
          previous_status?: string | null
          promo_code?: string | null
          promo_code_id?: string | null
          scheduled_at?: string | null
          session_type: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          admin_notes?: string | null
          company?: string | null
          confirmed_date?: string | null
          confirmed_time?: string | null
          converted_session_id?: string | null
          country?: string
          created_at?: string
          description?: string
          discount_value?: number | null
          email?: string
          final_price?: number | null
          full_name?: string
          id?: string
          meeting_link?: string | null
          meeting_method?: string | null
          original_price?: number | null
          payment_status?: string | null
          phone?: string
          preferred_date?: string | null
          preferred_time?: string | null
          previous_status?: string | null
          promo_code?: string | null
          promo_code_id?: string | null
          scheduled_at?: string | null
          session_type?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "booking_requests_converted_session_id_fkey"
            columns: ["converted_session_id"]
            isOneToOne: false
            referencedRelation: "advisory_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_requests_promo_code_id_fkey"
            columns: ["promo_code_id"]
            isOneToOne: false
            referencedRelation: "promo_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      bookings: {
        Row: {
          booking_date: string | null
          booking_time: string | null
          car_type: string | null
          created_at: string | null
          full_name: string
          id: number
          notes: string | null
          phone: string
          service: string | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          booking_date?: string | null
          booking_time?: string | null
          car_type?: string | null
          created_at?: string | null
          full_name: string
          id?: never
          notes?: string | null
          phone: string
          service?: string | null
          status?: string | null
        }
        Update: {
          booking_date?: string | null
          booking_time?: string | null
          car_type?: string | null
          created_at?: string | null
          full_name?: string
          id?: never
          notes?: string | null
          phone?: string
          service?: string | null
          status?: string | null
        }
        Relationships: []
      }
      clients: {
        Row: {
          active: boolean
          created_at: string
          display_order: number
          id: string
          logo_url: string | null
          name: string
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          display_order?: number
          id?: string
          logo_url?: string | null
          name: string
          website_url?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          display_order?: number
          id?: string
          logo_url?: string | null
          name?: string
          website_url?: string | null
        }
        Relationships: []
      }
      contact_messages: {
        Row: {
          created_at: string
          email: string | null
          full_name: string
          id: string
          message: string
          phone: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          message: string
          phone: string
          status?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          message?: string
          phone?: string
          status?: string
        }
        Relationships: []
      }
      digital_assets: {
        Row: {
          asset_type: string
          created_at: string | null
          id: string
          name: string
          notes: string | null
          project_id: string | null
          updated_at: string | null
          user_id: string | null
          value: string | null
        }
        ComputedFields: never
        Insert: {
          asset_type: string
          created_at?: string | null
          id?: string
          name: string
          notes?: string | null
          project_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          value?: string | null
        }
        Update: {
          asset_type?: string
          created_at?: string | null
          id?: string
          name?: string
          notes?: string | null
          project_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "digital_assets_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      domains: {
        Row: {
          auto_renew: boolean | null
          created_at: string | null
          domain_name: string
          expiry_date: string
          id: string
          notes: string | null
          project_id: string | null
          purchase_date: string | null
          registrar: string | null
          renewal_cost: number | null
          status: string | null
          updated_at: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          auto_renew?: boolean | null
          created_at?: string | null
          domain_name: string
          expiry_date: string
          id?: string
          notes?: string | null
          project_id?: string | null
          purchase_date?: string | null
          registrar?: string | null
          renewal_cost?: number | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          auto_renew?: boolean | null
          created_at?: string | null
          domain_name?: string
          expiry_date?: string
          id?: string
          notes?: string | null
          project_id?: string | null
          purchase_date?: string | null
          registrar?: string | null
          renewal_cost?: number | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "domains_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      email_queue: {
        Row: {
          body_rendered: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          recipient_email: string
          recipient_name: string | null
          related_service: string | null
          scheduled_for: string | null
          status: string
          subject: string
          template_id: string | null
          template_key: string
          updated_at: string
          variables: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          body_rendered: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          recipient_email: string
          recipient_name?: string | null
          related_service?: string | null
          scheduled_for?: string | null
          status?: string
          subject: string
          template_id?: string | null
          template_key: string
          updated_at?: string
          variables?: NonNullable<Json>
        }
        Update: {
          body_rendered?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          recipient_email?: string
          recipient_name?: string | null
          related_service?: string | null
          scheduled_for?: string | null
          status?: string
          subject?: string
          template_id?: string | null
          template_key?: string
          updated_at?: string
          variables?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "email_queue_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "email_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      email_templates: {
        Row: {
          body_ar: string
          body_en: string
          category: string
          created_at: string
          id: string
          name_ar: string
          name_en: string
          status: string
          subject_ar: string
          subject_en: string
          template_key: string
          updated_at: string
          variables: string[]
        }
        ComputedFields: never
        Insert: {
          body_ar: string
          body_en: string
          category: string
          created_at?: string
          id?: string
          name_ar: string
          name_en: string
          status?: string
          subject_ar: string
          subject_en: string
          template_key: string
          updated_at?: string
          variables?: string[]
        }
        Update: {
          body_ar?: string
          body_en?: string
          category?: string
          created_at?: string
          id?: string
          name_ar?: string
          name_en?: string
          status?: string
          subject_ar?: string
          subject_en?: string
          template_key?: string
          updated_at?: string
          variables?: string[]
        }
        Relationships: []
      }
      email_trigger_rules: {
        Row: {
          created_at: string
          delay_minutes: number
          entity_type: string | null
          id: string
          is_active: boolean
          name_ar: string
          name_en: string
          template_id: string | null
          template_key: string
          trigger_event: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delay_minutes?: number
          entity_type?: string | null
          id?: string
          is_active?: boolean
          name_ar: string
          name_en: string
          template_id?: string | null
          template_key: string
          trigger_event: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          delay_minutes?: number
          entity_type?: string | null
          id?: string
          is_active?: boolean
          name_ar?: string
          name_en?: string
          template_id?: string | null
          template_key?: string
          trigger_event?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_trigger_rules_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "email_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          category: string
          created_at: string
          currency: string
          description: string
          expense_date: string
          id: string
          method: string | null
          notes: string | null
          reference: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          category?: string
          created_at?: string
          currency?: string
          description: string
          expense_date?: string
          id?: string
          method?: string | null
          notes?: string | null
          reference?: string | null
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          currency?: string
          description?: string
          expense_date?: string
          id?: string
          method?: string | null
          notes?: string | null
          reference?: string | null
        }
        Relationships: []
      }
      factory_payable_payments: {
        Row: {
          amount: number
          created_at: string
          currency: string
          id: string
          method: string
          notes: string | null
          payable_id: string
          payment_date: string
          reference: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          id?: string
          method?: string
          notes?: string | null
          payable_id: string
          payment_date?: string
          reference?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          id?: string
          method?: string
          notes?: string | null
          payable_id?: string
          payment_date?: string
          reference?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "factory_payable_payments_payable_id_fkey"
            columns: ["payable_id"]
            isOneToOne: false
            referencedRelation: "factory_payables"
            referencedColumns: ["id"]
          },
        ]
      }
      factory_payables: {
        Row: {
          amount_paid: number
          category: string | null
          created_at: string
          currency: string
          description: string | null
          due_date: string | null
          id: string
          invoice_date: string | null
          invoice_ref: string | null
          notes: string | null
          status: string
          supplier_name: string
          supplier_name_ar: string | null
          total_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_paid?: number
          category?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          due_date?: string | null
          id?: string
          invoice_date?: string | null
          invoice_ref?: string | null
          notes?: string | null
          status?: string
          supplier_name: string
          supplier_name_ar?: string | null
          total_amount?: number
          updated_at?: string
        }
        Update: {
          amount_paid?: number
          category?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          due_date?: string | null
          id?: string
          invoice_date?: string | null
          invoice_ref?: string | null
          notes?: string | null
          status?: string
          supplier_name?: string
          supplier_name_ar?: string | null
          total_amount?: number
          updated_at?: string
        }
        Relationships: []
      }
      fail_kit_requests: {
        Row: {
          admin_notes: string | null
          assessment_id: string | null
          assigned_to: string | null
          country: string | null
          created_at: string
          discount: number | null
          email: string
          failure_category: string | null
          final_price: number | null
          full_name: string
          id: string
          mini_assessment_answers: Json | null
          payment_status: string
          previous_status: string | null
          price: number
          promo_code: string | null
          promo_code_id: string | null
          recommended_service: string | null
          request_number: string | null
          risk_score: number | null
          severity: string | null
          status: string
          updated_at: string
          updated_by: string | null
          urgency_level: string | null
          valley_lead_id: string | null
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          assessment_id?: string | null
          assigned_to?: string | null
          country?: string | null
          created_at?: string
          discount?: number | null
          email: string
          failure_category?: string | null
          final_price?: number | null
          full_name: string
          id?: string
          mini_assessment_answers?: Json | null
          payment_status?: string
          previous_status?: string | null
          price?: number
          promo_code?: string | null
          promo_code_id?: string | null
          recommended_service?: string | null
          request_number?: string | null
          risk_score?: number | null
          severity?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          urgency_level?: string | null
          valley_lead_id?: string | null
        }
        Update: {
          admin_notes?: string | null
          assessment_id?: string | null
          assigned_to?: string | null
          country?: string | null
          created_at?: string
          discount?: number | null
          email?: string
          failure_category?: string | null
          final_price?: number | null
          full_name?: string
          id?: string
          mini_assessment_answers?: Json | null
          payment_status?: string
          previous_status?: string | null
          price?: number
          promo_code?: string | null
          promo_code_id?: string | null
          recommended_service?: string | null
          request_number?: string | null
          risk_score?: number | null
          severity?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          urgency_level?: string | null
          valley_lead_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fail_kit_requests_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "founder_assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fail_kit_requests_promo_code_id_fkey"
            columns: ["promo_code_id"]
            isOneToOne: false
            referencedRelation: "promo_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fail_kit_requests_valley_lead_id_fkey"
            columns: ["valley_lead_id"]
            isOneToOne: false
            referencedRelation: "valley_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      files: {
        Row: {
          created_at: string | null
          file_type: string | null
          id: string
          name: string
          project_id: string | null
          size_bytes: number | null
          url: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          file_type?: string | null
          id?: string
          name: string
          project_id?: string | null
          size_bytes?: number | null
          url: string
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          file_type?: string | null
          id?: string
          name?: string
          project_id?: string | null
          size_bytes?: number | null
          url?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "files_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      follow_ups: {
        Row: {
          assessment_id: string | null
          completed_at: string | null
          created_at: string | null
          due_date: string | null
          founder_email: string | null
          founder_name: string | null
          id: string
          note: string | null
          priority: string | null
          session_id: string | null
          status: string | null
          title: string
          type: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          assessment_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          due_date?: string | null
          founder_email?: string | null
          founder_name?: string | null
          id?: string
          note?: string | null
          priority?: string | null
          session_id?: string | null
          status?: string | null
          title: string
          type?: string | null
          updated_at?: string | null
        }
        Update: {
          assessment_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          due_date?: string | null
          founder_email?: string | null
          founder_name?: string | null
          id?: string
          note?: string | null
          priority?: string | null
          session_id?: string | null
          status?: string | null
          title?: string
          type?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "follow_ups_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "founder_assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follow_ups_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "advisory_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      founder_assessments: {
        Row: {
          answers: Json | null
          blind_spots: string[] | null
          case_code: string | null
          company: string | null
          country: string | null
          created_at: string | null
          email: string
          founder_health_score: number | null
          id: string
          insight: string | null
          lead_source: string | null
          name: string | null
          primary_failure_mode: string | null
          risk_level: string | null
          risk_score: number | null
          sector: string | null
          stage: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          answers?: Json | null
          blind_spots?: string[] | null
          case_code?: string | null
          company?: string | null
          country?: string | null
          created_at?: string | null
          email: string
          founder_health_score?: number | null
          id?: string
          insight?: string | null
          lead_source?: string | null
          name?: string | null
          primary_failure_mode?: string | null
          risk_level?: string | null
          risk_score?: number | null
          sector?: string | null
          stage?: string | null
          user_agent?: string | null
        }
        Update: {
          answers?: Json | null
          blind_spots?: string[] | null
          case_code?: string | null
          company?: string | null
          country?: string | null
          created_at?: string | null
          email?: string
          founder_health_score?: number | null
          id?: string
          insight?: string | null
          lead_source?: string | null
          name?: string | null
          primary_failure_mode?: string | null
          risk_level?: string | null
          risk_score?: number | null
          sector?: string | null
          stage?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      inventory: {
        Row: {
          category: string | null
          cost_price: number | null
          created_at: string
          id: string
          is_active: boolean
          minimum_stock: number
          notes: string | null
          price_list_id: string | null
          product_name: string
          product_name_ar: string | null
          quantity_in_stock: number
          selling_price: number | null
          sku: string | null
          unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          cost_price?: number | null
          created_at?: string
          id?: string
          is_active?: boolean
          minimum_stock?: number
          notes?: string | null
          price_list_id?: string | null
          product_name: string
          product_name_ar?: string | null
          quantity_in_stock?: number
          selling_price?: number | null
          sku?: string | null
          unit?: string | null
          updated_at?: string
        }
        Update: {
          category?: string | null
          cost_price?: number | null
          created_at?: string
          id?: string
          is_active?: boolean
          minimum_stock?: number
          notes?: string | null
          price_list_id?: string | null
          product_name?: string
          product_name_ar?: string | null
          quantity_in_stock?: number
          selling_price?: number | null
          sku?: string | null
          unit?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      missing_items: {
        Row: {
          created_at: string | null
          deadline: string | null
          id: string
          name: string
          priority: string | null
          project_id: string | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          deadline?: string | null
          id?: string
          name: string
          priority?: string | null
          project_id?: string | null
          status?: string | null
        }
        Update: {
          created_at?: string | null
          deadline?: string | null
          id?: string
          name?: string
          priority?: string | null
          project_id?: string | null
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "missing_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      notes: {
        Row: {
          category: string | null
          content: string | null
          created_at: string | null
          id: string
          is_todo: boolean | null
          priority: string | null
          project_id: string | null
          title: string
          todo_done: boolean | null
          updated_at: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          content?: string | null
          created_at?: string | null
          id?: string
          is_todo?: boolean | null
          priority?: string | null
          project_id?: string | null
          title: string
          todo_done?: boolean | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          category?: string | null
          content?: string | null
          created_at?: string | null
          id?: string
          is_todo?: boolean | null
          priority?: string | null
          project_id?: string | null
          title?: string
          todo_done?: boolean | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notes_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      parent_companies: {
        Row: {
          created_at: string | null
          description: string | null
          id: string
          logo_url: string | null
          name: string
          sector_id: string | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          description?: string | null
          id?: string
          logo_url?: string | null
          name: string
          sector_id?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          description?: string | null
          id?: string
          logo_url?: string | null
          name?: string
          sector_id?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "parent_companies_sector_id_fkey"
            columns: ["sector_id"]
            isOneToOne: false
            referencedRelation: "sectors"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_events: {
        Row: {
          created_at: string
          event_description: string | null
          event_type: string
          id: string
          payment_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_description?: string | null
          event_type: string
          id?: string
          payment_id: string
        }
        Update: {
          created_at?: string
          event_description?: string | null
          event_type?: string
          id?: string
          payment_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_events_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          created_at: string
          currency: string
          customer_email: string
          customer_name: string
          discount: number
          final_amount: number
          id: string
          payment_provider: string
          payment_reference: string | null
          payment_status: string
          provider_reference: string | null
          related_entity_id: string | null
          related_entity_type: string | null
          service_key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          currency?: string
          customer_email: string
          customer_name: string
          discount?: number
          final_amount?: number
          id?: string
          payment_provider?: string
          payment_reference?: string | null
          payment_status?: string
          provider_reference?: string | null
          related_entity_id?: string | null
          related_entity_type?: string | null
          service_key: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          customer_email?: string
          customer_name?: string
          discount?: number
          final_amount?: number
          id?: string
          payment_provider?: string
          payment_reference?: string | null
          payment_status?: string
          provider_reference?: string | null
          related_entity_id?: string | null
          related_entity_type?: string | null
          service_key?: string
          updated_at?: string
        }
        Relationships: []
      }
      price_list: {
        Row: {
          b2b_price: number
          category: string | null
          cost_price: number
          created_at: string
          currency: string
          id: string
          is_active: boolean
          margin_amount: number
          margin_percent: number
          minimum_price: number
          notes: string | null
          product_id: string | null
          product_name: string
          product_name_ar: string | null
          selling_price: number
          size_or_unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          b2b_price?: number
          category?: string | null
          cost_price?: number
          created_at?: string
          currency?: string
          id?: string
          is_active?: boolean
          margin_amount?: number
          margin_percent?: number
          minimum_price?: number
          notes?: string | null
          product_id?: string | null
          product_name: string
          product_name_ar?: string | null
          selling_price?: number
          size_or_unit?: string | null
          updated_at?: string
        }
        Update: {
          b2b_price?: number
          category?: string | null
          cost_price?: number
          created_at?: string
          currency?: string
          id?: string
          is_active?: boolean
          margin_amount?: number
          margin_percent?: number
          minimum_price?: number
          notes?: string | null
          product_id?: string | null
          product_name?: string
          product_name_ar?: string | null
          selling_price?: number
          size_or_unit?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      product_requests: {
        Row: {
          business_type: string | null
          city: string | null
          company_name: string | null
          created_at: string
          customer_name: string
          email: string | null
          estimated_value: number | null
          id: string
          internal_notes: string | null
          lost_reason: string | null
          next_follow_up_at: string | null
          notes: string | null
          phone: string
          product_id: string | null
          product_name: string
          quantity: number
          quoted_value: number | null
          status: string
        }
        ComputedFields: never
        Insert: {
          business_type?: string | null
          city?: string | null
          company_name?: string | null
          created_at?: string
          customer_name: string
          email?: string | null
          estimated_value?: number | null
          id?: string
          internal_notes?: string | null
          lost_reason?: string | null
          next_follow_up_at?: string | null
          notes?: string | null
          phone: string
          product_id?: string | null
          product_name: string
          quantity?: number
          quoted_value?: number | null
          status?: string
        }
        Update: {
          business_type?: string | null
          city?: string | null
          company_name?: string | null
          created_at?: string
          customer_name?: string
          email?: string | null
          estimated_value?: number | null
          id?: string
          internal_notes?: string | null
          lost_reason?: string | null
          next_follow_up_at?: string | null
          notes?: string | null
          phone?: string
          product_id?: string | null
          product_name?: string
          quantity?: number
          quoted_value?: number | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_requests_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          category: string
          created_at: string
          description: string | null
          description_ar: string | null
          dilution_ratio: string | null
          display_order: number
          features: Json | null
          features_ar: Json | null
          id: string
          image_url: string | null
          is_featured: boolean
          name: string
          name_ar: string | null
          price: number | null
          sizes: Json | null
          status: string
          suitable_for: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          description?: string | null
          description_ar?: string | null
          dilution_ratio?: string | null
          display_order?: number
          features?: Json | null
          features_ar?: Json | null
          id?: string
          image_url?: string | null
          is_featured?: boolean
          name: string
          name_ar?: string | null
          price?: number | null
          sizes?: Json | null
          status?: string
          suitable_for?: string | null
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string | null
          description_ar?: string | null
          dilution_ratio?: string | null
          display_order?: number
          features?: Json | null
          features_ar?: Json | null
          id?: string
          image_url?: string | null
          is_featured?: boolean
          name?: string
          name_ar?: string | null
          price?: number | null
          sizes?: Json | null
          status?: string
          suitable_for?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      project_updates: {
        Row: {
          content: string
          created_at: string | null
          id: string
          project_id: string | null
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string | null
          id?: string
          project_id?: string | null
        }
        Update: {
          content?: string
          created_at?: string | null
          id?: string
          project_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_updates_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          branding_progress: number | null
          created_at: string | null
          description: string | null
          estimated_budget: number | null
          estimated_roi: number | null
          expected_revenue: number | null
          financial_study_progress: number | null
          funding_model: string | null
          funding_progress: number | null
          id: string
          investor_funding: number | null
          legal_progress: number | null
          logo_url: string | null
          marketing_progress: number | null
          mission: string | null
          name: string
          operations_progress: number | null
          parent_company_id: string | null
          priority: string
          progress: number | null
          purpose: string | null
          risk_level: string | null
          risk_reasons: Json | null
          risk_score: number | null
          sector_id: string | null
          self_funding: number | null
          start_date: string | null
          status: string
          team_building_progress: number | null
          technology_progress: number | null
          updated_at: string | null
          user_id: string | null
          vision: string | null
        }
        ComputedFields: never
        Insert: {
          branding_progress?: number | null
          created_at?: string | null
          description?: string | null
          estimated_budget?: number | null
          estimated_roi?: number | null
          expected_revenue?: number | null
          financial_study_progress?: number | null
          funding_model?: string | null
          funding_progress?: number | null
          id?: string
          investor_funding?: number | null
          legal_progress?: number | null
          logo_url?: string | null
          marketing_progress?: number | null
          mission?: string | null
          name: string
          operations_progress?: number | null
          parent_company_id?: string | null
          priority?: string
          progress?: number | null
          purpose?: string | null
          risk_level?: string | null
          risk_reasons?: Json | null
          risk_score?: number | null
          sector_id?: string | null
          self_funding?: number | null
          start_date?: string | null
          status?: string
          team_building_progress?: number | null
          technology_progress?: number | null
          updated_at?: string | null
          user_id?: string | null
          vision?: string | null
        }
        Update: {
          branding_progress?: number | null
          created_at?: string | null
          description?: string | null
          estimated_budget?: number | null
          estimated_roi?: number | null
          expected_revenue?: number | null
          financial_study_progress?: number | null
          funding_model?: string | null
          funding_progress?: number | null
          id?: string
          investor_funding?: number | null
          legal_progress?: number | null
          logo_url?: string | null
          marketing_progress?: number | null
          mission?: string | null
          name?: string
          operations_progress?: number | null
          parent_company_id?: string | null
          priority?: string
          progress?: number | null
          purpose?: string | null
          risk_level?: string | null
          risk_reasons?: Json | null
          risk_score?: number | null
          sector_id?: string | null
          self_funding?: number | null
          start_date?: string | null
          status?: string
          team_building_progress?: number | null
          technology_progress?: number | null
          updated_at?: string | null
          user_id?: string | null
          vision?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "projects_parent_company_id_fkey"
            columns: ["parent_company_id"]
            isOneToOne: false
            referencedRelation: "parent_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_sector_id_fkey"
            columns: ["sector_id"]
            isOneToOne: false
            referencedRelation: "sectors"
            referencedColumns: ["id"]
          },
        ]
      }
      promo_code_redemptions: {
        Row: {
          code: string
          discount_type: string | null
          discount_value: number | null
          email: string
          id: string
          promo_code_id: string
          redeemed_at: string
          related_id: string | null
          related_type: string | null
          service_key: string
        }
        ComputedFields: never
        Insert: {
          code: string
          discount_type?: string | null
          discount_value?: number | null
          email: string
          id?: string
          promo_code_id: string
          redeemed_at?: string
          related_id?: string | null
          related_type?: string | null
          service_key: string
        }
        Update: {
          code?: string
          discount_type?: string | null
          discount_value?: number | null
          email?: string
          id?: string
          promo_code_id?: string
          redeemed_at?: string
          related_id?: string | null
          related_type?: string | null
          service_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "promo_code_redemptions_promo_code_id_fkey"
            columns: ["promo_code_id"]
            isOneToOne: false
            referencedRelation: "promo_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      promo_codes: {
        Row: {
          active: boolean
          code: string
          created_at: string
          description: string | null
          discount_type: string
          discount_value: number
          ends_at: string
          id: string
          max_uses: number | null
          max_uses_per_customer: number
          service_key: string
          starts_at: string
          title: string | null
          updated_at: string
          used_count: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          description?: string | null
          discount_type: string
          discount_value?: number
          ends_at: string
          id?: string
          max_uses?: number | null
          max_uses_per_customer?: number
          service_key: string
          starts_at: string
          title?: string | null
          updated_at?: string
          used_count?: number
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          description?: string | null
          discount_type?: string
          discount_value?: number
          ends_at?: string
          id?: string
          max_uses?: number | null
          max_uses_per_customer?: number
          service_key?: string
          starts_at?: string
          title?: string | null
          updated_at?: string
          used_count?: number
        }
        Relationships: []
      }
      quotation_items: {
        Row: {
          created_at: string
          description: string | null
          discount_amount: number
          discount_percent: number
          id: string
          inventory_id: string | null
          line_total: number
          product_id: string | null
          product_name: string
          product_name_ar: string | null
          quantity: number
          quotation_id: string
          unit: string | null
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          discount_amount?: number
          discount_percent?: number
          id?: string
          inventory_id?: string | null
          line_total?: number
          product_id?: string | null
          product_name: string
          product_name_ar?: string | null
          quantity?: number
          quotation_id: string
          unit?: string | null
          unit_price?: number
        }
        Update: {
          created_at?: string
          description?: string | null
          discount_amount?: number
          discount_percent?: number
          id?: string
          inventory_id?: string | null
          line_total?: number
          product_id?: string | null
          product_name?: string
          product_name_ar?: string | null
          quantity?: number
          quotation_id?: string
          unit?: string | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "quotation_items_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotation_items_quotation_id_fkey"
            columns: ["quotation_id"]
            isOneToOne: false
            referencedRelation: "quotations"
            referencedColumns: ["id"]
          },
        ]
      }
      quotations: {
        Row: {
          business_type: string | null
          city: string | null
          company_name: string | null
          created_at: string
          currency: string
          customer_name: string
          delivery_terms: string | null
          discount_amount: number
          email: string | null
          email_body: string | null
          email_subject: string | null
          id: string
          language: string
          notes: string | null
          payment_terms: string | null
          phone: string | null
          quotation_number: string
          request_id: string | null
          status: string
          subtotal: number
          total_amount: number
          updated_at: string
          validity_days: number
        }
        ComputedFields: never
        Insert: {
          business_type?: string | null
          city?: string | null
          company_name?: string | null
          created_at?: string
          currency?: string
          customer_name?: string
          delivery_terms?: string | null
          discount_amount?: number
          email?: string | null
          email_body?: string | null
          email_subject?: string | null
          id?: string
          language?: string
          notes?: string | null
          payment_terms?: string | null
          phone?: string | null
          quotation_number: string
          request_id?: string | null
          status?: string
          subtotal?: number
          total_amount?: number
          updated_at?: string
          validity_days?: number
        }
        Update: {
          business_type?: string | null
          city?: string | null
          company_name?: string | null
          created_at?: string
          currency?: string
          customer_name?: string
          delivery_terms?: string | null
          discount_amount?: number
          email?: string | null
          email_body?: string | null
          email_subject?: string | null
          id?: string
          language?: string
          notes?: string | null
          payment_terms?: string | null
          phone?: string | null
          quotation_number?: string
          request_id?: string | null
          status?: string
          subtotal?: number
          total_amount?: number
          updated_at?: string
          validity_days?: number
        }
        Relationships: [
          {
            foreignKeyName: "quotations_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "product_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      report_requests: {
        Row: {
          admin_notes: string | null
          approved_at: string | null
          assessment_id: string | null
          company: string | null
          created_at: string
          discount_value: number | null
          email: string
          final_price: number | null
          full_name: string | null
          id: string
          original_price: number | null
          payment_status: string
          previous_status: string | null
          primary_failure_mode: string | null
          promo_code: string | null
          promo_code_id: string | null
          report_type: string
          risk_level: string | null
          risk_score: number | null
          scheduled_for: string | null
          sent_at: string | null
          updated_at: string
          updated_by: string | null
          valley_lead_id: string | null
          workflow_status: string
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          approved_at?: string | null
          assessment_id?: string | null
          company?: string | null
          created_at?: string
          discount_value?: number | null
          email: string
          final_price?: number | null
          full_name?: string | null
          id?: string
          original_price?: number | null
          payment_status?: string
          previous_status?: string | null
          primary_failure_mode?: string | null
          promo_code?: string | null
          promo_code_id?: string | null
          report_type?: string
          risk_level?: string | null
          risk_score?: number | null
          scheduled_for?: string | null
          sent_at?: string | null
          updated_at?: string
          updated_by?: string | null
          valley_lead_id?: string | null
          workflow_status?: string
        }
        Update: {
          admin_notes?: string | null
          approved_at?: string | null
          assessment_id?: string | null
          company?: string | null
          created_at?: string
          discount_value?: number | null
          email?: string
          final_price?: number | null
          full_name?: string | null
          id?: string
          original_price?: number | null
          payment_status?: string
          previous_status?: string | null
          primary_failure_mode?: string | null
          promo_code?: string | null
          promo_code_id?: string | null
          report_type?: string
          risk_level?: string | null
          risk_score?: number | null
          scheduled_for?: string | null
          sent_at?: string | null
          updated_at?: string
          updated_by?: string | null
          valley_lead_id?: string | null
          workflow_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_requests_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "founder_assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_requests_promo_code_id_fkey"
            columns: ["promo_code_id"]
            isOneToOne: false
            referencedRelation: "promo_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_requests_valley_lead_id_fkey"
            columns: ["valley_lead_id"]
            isOneToOne: false
            referencedRelation: "valley_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      report_templates: {
        Row: {
          active: boolean
          category: string
          created_at: string
          id: string
          recommendations: string | null
          summary: string | null
          tags: string[] | null
          template_name: string
          title: string
          updated_at: string
          use_count: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category?: string
          created_at?: string
          id?: string
          recommendations?: string | null
          summary?: string | null
          tags?: string[] | null
          template_name: string
          title: string
          updated_at?: string
          use_count?: number
        }
        Update: {
          active?: boolean
          category?: string
          created_at?: string
          id?: string
          recommendations?: string | null
          summary?: string | null
          tags?: string[] | null
          template_name?: string
          title?: string
          updated_at?: string
          use_count?: number
        }
        Relationships: []
      }
      sales_invoice_installments: {
        Row: {
          amount_due: number
          created_at: string
          currency: string
          due_date: string
          id: string
          installment_seq: number
          invoice_id: string
          notes: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_due: number
          created_at?: string
          currency?: string
          due_date: string
          id?: string
          installment_seq: number
          invoice_id: string
          notes?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount_due?: number
          created_at?: string
          currency?: string
          due_date?: string
          id?: string
          installment_seq?: number
          invoice_id?: string
          notes?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_invoice_installments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "sales_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_invoice_items: {
        Row: {
          created_at: string
          description: string | null
          discount_amount: number
          discount_percent: number
          id: string
          inventory_id: string | null
          invoice_id: string
          line_total: number
          product_id: string | null
          product_name: string
          product_name_ar: string | null
          quantity: number
          unit: string | null
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          discount_amount?: number
          discount_percent?: number
          id?: string
          inventory_id?: string | null
          invoice_id: string
          line_total?: number
          product_id?: string | null
          product_name: string
          product_name_ar?: string | null
          quantity?: number
          unit?: string | null
          unit_price?: number
        }
        Update: {
          created_at?: string
          description?: string | null
          discount_amount?: number
          discount_percent?: number
          id?: string
          inventory_id?: string | null
          invoice_id?: string
          line_total?: number
          product_id?: string | null
          product_name?: string
          product_name_ar?: string | null
          quantity?: number
          unit?: string | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "sales_invoice_items_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_invoice_items_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "sales_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_invoice_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_invoice_payments: {
        Row: {
          amount: number
          created_at: string
          currency: string
          id: string
          idempotency_key: string | null
          installment_id: string | null
          invoice_id: string
          is_legacy: boolean
          method: string
          notes: string | null
          payment_date: string
          payment_number: string
          reference: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          id?: string
          idempotency_key?: string | null
          installment_id?: string | null
          invoice_id: string
          is_legacy?: boolean
          method?: string
          notes?: string | null
          payment_date?: string
          payment_number: string
          reference?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          id?: string
          idempotency_key?: string | null
          installment_id?: string | null
          invoice_id?: string
          is_legacy?: boolean
          method?: string
          notes?: string | null
          payment_date?: string
          payment_number?: string
          reference?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_invoice_payments_installment_id_fkey"
            columns: ["installment_id"]
            isOneToOne: false
            referencedRelation: "sales_invoice_installments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_invoice_payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "sales_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_invoices: {
        Row: {
          amount_paid: number
          city: string | null
          company_name: string | null
          created_at: string
          currency: string
          customer_name: string
          delivery_terms: string | null
          discount_amount: number
          due_date: string | null
          email: string | null
          id: string
          invoice_date: string
          invoice_number: string
          language: string
          notes: string | null
          payment_terms: string | null
          phone: string | null
          quotation_id: string | null
          status: string
          stock_deducted: boolean
          stock_returned: boolean
          subtotal: number
          total_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_paid?: number
          city?: string | null
          company_name?: string | null
          created_at?: string
          currency?: string
          customer_name: string
          delivery_terms?: string | null
          discount_amount?: number
          due_date?: string | null
          email?: string | null
          id?: string
          invoice_date?: string
          invoice_number: string
          language?: string
          notes?: string | null
          payment_terms?: string | null
          phone?: string | null
          quotation_id?: string | null
          status?: string
          stock_deducted?: boolean
          stock_returned?: boolean
          subtotal?: number
          total_amount?: number
          updated_at?: string
        }
        Update: {
          amount_paid?: number
          city?: string | null
          company_name?: string | null
          created_at?: string
          currency?: string
          customer_name?: string
          delivery_terms?: string | null
          discount_amount?: number
          due_date?: string | null
          email?: string | null
          id?: string
          invoice_date?: string
          invoice_number?: string
          language?: string
          notes?: string | null
          payment_terms?: string | null
          phone?: string | null
          quotation_id?: string | null
          status?: string
          stock_deducted?: boolean
          stock_returned?: boolean
          subtotal?: number
          total_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_invoices_quotation_id_fkey"
            columns: ["quotation_id"]
            isOneToOne: false
            referencedRelation: "quotations"
            referencedColumns: ["id"]
          },
        ]
      }
      sectors: {
        Row: {
          color: string | null
          created_at: string | null
          icon: string | null
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string | null
          icon?: string | null
          id?: string
          name: string
        }
        Update: {
          color?: string | null
          created_at?: string | null
          icon?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      services: {
        Row: {
          accepts_promo_codes: boolean
          active: boolean
          category: string
          created_at: string
          description_ar: string | null
          description_en: string | null
          duration_minutes: number | null
          id: string
          price: number
          service_key: string
          service_name: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepts_promo_codes?: boolean
          active?: boolean
          category?: string
          created_at?: string
          description_ar?: string | null
          description_en?: string | null
          duration_minutes?: number | null
          id?: string
          price?: number
          service_key: string
          service_name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          accepts_promo_codes?: boolean
          active?: boolean
          category?: string
          created_at?: string
          description_ar?: string | null
          description_en?: string | null
          duration_minutes?: number | null
          id?: string
          price?: number
          service_key?: string
          service_name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      social_accounts: {
        Row: {
          created_at: string | null
          email: string | null
          id: string
          notes: string | null
          password_hint: string | null
          platform: string
          profile_link: string | null
          project_id: string | null
          updated_at: string | null
          user_id: string | null
          username: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          email?: string | null
          id?: string
          notes?: string | null
          password_hint?: string | null
          platform: string
          profile_link?: string | null
          project_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          username?: string | null
        }
        Update: {
          created_at?: string | null
          email?: string | null
          id?: string
          notes?: string | null
          password_hint?: string | null
          platform?: string
          profile_link?: string | null
          project_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "social_accounts_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      testimonials: {
        Row: {
          author_name: string
          author_role: string | null
          company: string | null
          created_at: string | null
          id: string
          order_index: number | null
          published: boolean | null
          quote: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          author_name: string
          author_role?: string | null
          company?: string | null
          created_at?: string | null
          id?: string
          order_index?: number | null
          published?: boolean | null
          quote: string
          updated_at?: string | null
        }
        Update: {
          author_name?: string
          author_role?: string | null
          company?: string | null
          created_at?: string | null
          id?: string
          order_index?: number | null
          published?: boolean | null
          quote?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      timelines: {
        Row: {
          created_at: string | null
          end_date: string | null
          id: string
          notes: string | null
          phase: string
          project_id: string | null
          sort_order: number | null
          start_date: string | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          end_date?: string | null
          id?: string
          notes?: string | null
          phase: string
          project_id?: string | null
          sort_order?: number | null
          start_date?: string | null
          status?: string | null
        }
        Update: {
          created_at?: string | null
          end_date?: string | null
          id?: string
          notes?: string | null
          phase?: string
          project_id?: string | null
          sort_order?: number | null
          start_date?: string | null
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "timelines_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          active: boolean
          created_at: string | null
          display_name: string | null
          id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string | null
          display_name?: string | null
          id?: string
          role?: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string | null
          display_name?: string | null
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      valley_leads: {
        Row: {
          assessment_id: string | null
          company: string | null
          completed: boolean
          completed_at: string | null
          country: string | null
          created_at: string
          email: string
          full_name: string | null
          id: string
          last_contacted_at: string | null
          last_question_index: number
          last_question_key: string | null
          lead_source: string | null
          primary_failure_mode: string | null
          requested_report: boolean
          requested_session: boolean
          retargeting_notes: string | null
          risk_level: string | null
          risk_score: number | null
          sector: string | null
          started_at: string
          startup_stage: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assessment_id?: string | null
          company?: string | null
          completed?: boolean
          completed_at?: string | null
          country?: string | null
          created_at?: string
          email: string
          full_name?: string | null
          id?: string
          last_contacted_at?: string | null
          last_question_index?: number
          last_question_key?: string | null
          lead_source?: string | null
          primary_failure_mode?: string | null
          requested_report?: boolean
          requested_session?: boolean
          retargeting_notes?: string | null
          risk_level?: string | null
          risk_score?: number | null
          sector?: string | null
          started_at?: string
          startup_stage?: string | null
          updated_at?: string
        }
        Update: {
          assessment_id?: string | null
          company?: string | null
          completed?: boolean
          completed_at?: string | null
          country?: string | null
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          last_contacted_at?: string | null
          last_question_index?: number
          last_question_key?: string | null
          lead_source?: string | null
          primary_failure_mode?: string | null
          requested_report?: boolean
          requested_session?: boolean
          retargeting_notes?: string | null
          risk_level?: string | null
          risk_score?: number | null
          sector?: string | null
          started_at?: string
          startup_stage?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "valley_leads_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "founder_assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      workflow_history: {
        Row: {
          changed_by: string | null
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          new_status: string
          notes: string | null
          old_status: string | null
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          new_status: string
          notes?: string | null
          old_status?: string | null
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          new_status?: string
          notes?: string | null
          old_status?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      has_role: {
        Args: { p_role: string; p_user_id: string }
        Returns: boolean
      }
      is_admin_or_finance: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      manage_invoice_installments: {
        Args: { p_installments: Json; p_invoice_id: string }
        Returns: Json
      }
      queue_email_for_template: {
        Args: {
          p_entity_id: string
          p_entity_type: string
          p_recipient_email: string
          p_recipient_name: string
          p_related_service: string
          p_template_key: string
          p_vars: Json
        }
        Returns: undefined
      }
      carzix_is_active_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      submit_invoice_payment_claim: {
        Args: { p_id: string; p_invoice_id: string; p_amount: number; p_payment_date: string; p_method: string; p_reference?: string; p_notes?: string; p_installment_id?: string; p_evidence_path?: string; p_received_by?: string }
        Returns: string
      }
      review_invoice_payment_claim: {
        Args: { p_id: string; p_approve: boolean; p_note?: string }
        Returns: string | null
      }
      record_invoice_payment: {
        Args: {
          p_amount: number
          p_currency?: string
          p_idempotency_key?: string
          p_installment_id?: string
          p_invoice_id: string
          p_method?: string
          p_notes?: string
          p_payment_date?: string
          p_reference?: string
        }
        Returns: Json
      }
      render_email_template: {
        Args: { tmpl: string; vars: Json }
        Returns: string
      }
      validate_promo_code: {
        Args: {
          input_code: string
          input_email: string
          input_service_key: string
        }
        Returns: Json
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

export type Product = Database["public"]["Tables"]["products"]["Row"];
export type Client = Database["public"]["Tables"]["clients"]["Row"];
export type ContactMessage = Database["public"]["Tables"]["contact_messages"]["Row"];
export type ProductRequest = Database["public"]["Tables"]["product_requests"]["Row"];
export type AnalyticsEventRow = Database["public"]["Tables"]["analytics_events"]["Row"];
export type Quotation = Database["public"]["Tables"]["quotations"]["Row"];
export type QuotationItem = Database["public"]["Tables"]["quotation_items"]["Row"];
export type PriceListItem = Database["public"]["Tables"]["price_list"]["Row"];
export type FactoryPayable = Database["public"]["Tables"]["factory_payables"]["Row"];
export type FactoryPayablePayment = Database["public"]["Tables"]["factory_payable_payments"]["Row"];
export type Expense = Database["public"]["Tables"]["expenses"]["Row"];
export type SalesInvoice = Database["public"]["Tables"]["sales_invoices"]["Row"];
export type SalesInvoiceItem = Database["public"]["Tables"]["sales_invoice_items"]["Row"];
export type SalesInvoiceInstallment = Database["public"]["Tables"]["sales_invoice_installments"]["Row"];
export type SalesInvoicePayment = Database["public"]["Tables"]["sales_invoice_payments"]["Row"];
export type ActivityLog = Database["public"]["Tables"]["activity_log"]["Row"];
