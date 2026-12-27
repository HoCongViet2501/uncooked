
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "ai_calls": {
                  Row: {
                    "calls": number,"day": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "calls": number,"day": string,"user_id": string
                  }
                  Update: {
                    "calls"?: number,"day"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"appeals": {
                  Row: {
                    "id": string,"requested_at": string,"resolved_at": string | null,"result": Database["public"]['Enums']["appeal_result"] | null,"retry_after": string | null,"submission_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"requested_at": string,"resolved_at"?: string | null,"result"?: Database["public"]['Enums']["appeal_result"] | null,"retry_after"?: string | null,"submission_id": string,"user_id": string
                  }
                  Update: {
                    "id"?: string,"requested_at"?: string,"resolved_at"?: string | null,"result"?: Database["public"]['Enums']["appeal_result"] | null,"retry_after"?: string | null,"submission_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "appeals_submission_id_user_id_fkey"
      columns: ["submission_id","user_id"]
isOneToOne: false
      referencedRelation: "submissions"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"assessments": {
                  Row: {
                    "contract_id": string | null,"created_at": string,"estimate": Json | null,"id": string,"items": NonNullable<Json>,"kind": string,"model": string | null,"prompt_version": string | null,"result": Json | null,"started_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contract_id"?: string | null,"created_at"?: string,"estimate"?: Json | null,"id"?: string,"items": NonNullable<Json>,"kind": string,"model"?: string | null,"prompt_version"?: string | null,"result"?: Json | null,"started_at"?: string,"user_id": string
                  }
                  Update: {
                    "contract_id"?: string | null,"created_at"?: string,"estimate"?: Json | null,"id"?: string,"items"?: NonNullable<Json>,"kind"?: string,"model"?: string | null,"prompt_version"?: string | null,"result"?: Json | null,"started_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "assessments_contract_id_user_id_fkey"
      columns: ["contract_id","user_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"blocklists": {
                  Row: {
                    "contract_id": string,"custom_domains": (string)[],"presets": (string)[],"user_id": string,"whitelist": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "contract_id": string,"custom_domains"?: (string)[],"presets"?: (string)[],"user_id": string,"whitelist"?: (string)[]
                  }
                  Update: {
                    "contract_id"?: string,"custom_domains"?: (string)[],"presets"?: (string)[],"user_id"?: string,"whitelist"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "blocklists_contract_id_user_id_fkey"
      columns: ["contract_id","user_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"connections": {
                  Row: {
                    "external_username": string,"id": string,"provider": Database["public"]['Enums']["connection_provider"],"repo": string | null,"user_id": string,"verification_code": string | null,"verified_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "external_username": string,"id"?: string,"provider": Database["public"]['Enums']["connection_provider"],"repo"?: string | null,"user_id": string,"verification_code"?: string | null,"verified_at"?: string | null
                  }
                  Update: {
                    "external_username"?: string,"id"?: string,"provider"?: Database["public"]['Enums']["connection_provider"],"repo"?: string | null,"user_id"?: string,"verification_code"?: string | null,"verified_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"contract_changes": {
                  Row: {
                    "applied_at": string | null,"cancelled_at": string | null,"change_group": Database["public"]['Enums']["change_group"],"contract_id": string,"effective_at": string,"feasibility": Json | null,"id": string,"kind": Database["public"]['Enums']["change_kind"],"ops": NonNullable<Json>,"requested_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "applied_at"?: string | null,"cancelled_at"?: string | null,"change_group": Database["public"]['Enums']["change_group"],"contract_id": string,"effective_at": string,"feasibility"?: Json | null,"id"?: string,"kind": Database["public"]['Enums']["change_kind"],"ops": NonNullable<Json>,"requested_at": string,"user_id": string
                  }
                  Update: {
                    "applied_at"?: string | null,"cancelled_at"?: string | null,"change_group"?: Database["public"]['Enums']["change_group"],"contract_id"?: string,"effective_at"?: string,"feasibility"?: Json | null,"id"?: string,"kind"?: Database["public"]['Enums']["change_kind"],"ops"?: NonNullable<Json>,"requested_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contract_changes_contract_id_user_id_fkey"
      columns: ["contract_id","user_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"contracts": {
                  Row: {
                    "best_streak": number,"block_mode": Database["public"]['Enums']["block_mode"] | null,"budget_min": number | null,"commitment_sentence": string | null,"created_at": string,"current_streak": number,"deadline": string | null,"goal": Json | null,"id": string,"last_warning_sent_at": string | null,"level": string | null,"playbook_slug": string,"playbook_version": number,"revision": number,"signed_at": string | null,"status": Database["public"]['Enums']["contract_status"],"tasks_per_hour": number | null,"user_id": string,"contract_json": Json | null
                  }
                  ComputedFields: "contract_json"
                  Insert: {
                    "best_streak"?: number,"block_mode"?: Database["public"]['Enums']["block_mode"] | null,"budget_min"?: number | null,"commitment_sentence"?: string | null,"created_at"?: string,"current_streak"?: number,"deadline"?: string | null,"goal"?: Json | null,"id"?: string,"last_warning_sent_at"?: string | null,"level"?: string | null,"playbook_slug": string,"playbook_version": number,"revision"?: number,"signed_at"?: string | null,"status"?: Database["public"]['Enums']["contract_status"],"tasks_per_hour"?: number | null,"user_id": string
                  }
                  Update: {
                    "best_streak"?: number,"block_mode"?: Database["public"]['Enums']["block_mode"] | null,"budget_min"?: number | null,"commitment_sentence"?: string | null,"created_at"?: string,"current_streak"?: number,"deadline"?: string | null,"goal"?: Json | null,"id"?: string,"last_warning_sent_at"?: string | null,"level"?: string | null,"playbook_slug"?: string,"playbook_version"?: number,"revision"?: number,"signed_at"?: string | null,"status"?: Database["public"]['Enums']["contract_status"],"tasks_per_hour"?: number | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"day_plans": {
                  Row: {
                    "contract_id": string,"date": string,"ends_at": string,"plan_after": string | null,"planned_at": string | null,"quota": number,"quota_met": boolean | null,"quota_ref": number,"settled_at": string | null,"starts_at": string,"streak_after": number | null,"tz": string,"user_id": string,"windows": NonNullable<Json>,"day_json": Json | null
                  }
                  ComputedFields: "day_json"
                  Insert: {
                    "contract_id": string,"date": string,"ends_at": string,"plan_after"?: string | null,"planned_at"?: string | null,"quota": number,"quota_met"?: boolean | null,"quota_ref": number,"settled_at"?: string | null,"starts_at": string,"streak_after"?: number | null,"tz": string,"user_id": string,"windows"?: NonNullable<Json>
                  }
                  Update: {
                    "contract_id"?: string,"date"?: string,"ends_at"?: string,"plan_after"?: string | null,"planned_at"?: string | null,"quota"?: number,"quota_met"?: boolean | null,"quota_ref"?: number,"settled_at"?: string | null,"starts_at"?: string,"streak_after"?: number | null,"tz"?: string,"user_id"?: string,"windows"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "day_plans_contract_id_user_id_fkey"
      columns: ["contract_id","user_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"debt_ledger": {
                  Row: {
                    "at": string,"contract_id": string,"delta": number,"id": string,"reason": Database["public"]['Enums']["ledger_reason"],"task_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at": string,"contract_id": string,"delta": number,"id"?: string,"reason": Database["public"]['Enums']["ledger_reason"],"task_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "at"?: string,"contract_id"?: string,"delta"?: number,"id"?: string,"reason"?: Database["public"]['Enums']["ledger_reason"],"task_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "debt_ledger_contract_id_user_id_fkey"
      columns: ["contract_id","user_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "debt_ledger_task_id_user_id_fkey"
      columns: ["task_id","user_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"device_usage": {
                  Row: {
                    "date": string,"device_id": string,"minutes": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "date": string,"device_id": string,"minutes"?: number,"user_id": string
                  }
                  Update: {
                    "date"?: string,"device_id"?: string,"minutes"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "device_usage_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    }
                  ]
                },"devices": {
                  Row: {
                    "created_at": string,"id": string,"incognito_allowed": boolean,"kind": Database["public"]['Enums']["device_kind"],"last_heartbeat_at": string | null,"last_sync_at": string | null,"token_hash": string | null,"uninstall_token_hash": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"incognito_allowed"?: boolean,"kind"?: Database["public"]['Enums']["device_kind"],"last_heartbeat_at"?: string | null,"last_sync_at"?: string | null,"token_hash"?: string | null,"uninstall_token_hash"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"incognito_allowed"?: boolean,"kind"?: Database["public"]['Enums']["device_kind"],"last_heartbeat_at"?: string | null,"last_sync_at"?: string | null,"token_hash"?: string | null,"uninstall_token_hash"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"discipline_records": {
                  Row: {
                    "at": string,"id": string,"kind": Database["public"]['Enums']["discipline_kind"],"ref_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at": string,"id"?: string,"kind": Database["public"]['Enums']["discipline_kind"],"ref_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["discipline_kind"],"ref_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"lockdowns": {
                  Row: {
                    "ends_at": string,"id": string,"kind": Database["public"]['Enums']["lockdown_kind"],"starts_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ends_at": string,"id"?: string,"kind": Database["public"]['Enums']["lockdown_kind"],"starts_at": string,"user_id": string
                  }
                  Update: {
                    "ends_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["lockdown_kind"],"starts_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"materials": {
                  Row: {
                    "contract_id": string | null,"created_at": string,"domains": (string)[],"extracted_outline": Json | null,"id": string,"model": string | null,"page_count": number | null,"prompt_version": string | null,"storage_path": string,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contract_id"?: string | null,"created_at"?: string,"domains"?: (string)[],"extracted_outline"?: Json | null,"id"?: string,"model"?: string | null,"page_count"?: number | null,"prompt_version"?: string | null,"storage_path": string,"title": string,"user_id": string
                  }
                  Update: {
                    "contract_id"?: string | null,"created_at"?: string,"domains"?: (string)[],"extracted_outline"?: Json | null,"id"?: string,"model"?: string | null,"page_count"?: number | null,"prompt_version"?: string | null,"storage_path"?: string,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "materials_contract_id_user_id_fkey"
      columns: ["contract_id","user_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "channel": string,"contract_id": string | null,"created_at": string,"dedupe_key": string | null,"id": string,"kind": string,"last_warning_contract_id": string | null,"payload": NonNullable<Json>,"sent_at": string | null,"status": Database["public"]['Enums']["notification_status"],"tried_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel": string,"contract_id"?: string | null,"created_at"?: string,"dedupe_key"?: string | null,"id"?: string,"kind": string,"last_warning_contract_id"?: never,"payload"?: NonNullable<Json>,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["notification_status"],"tried_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "channel"?: string,"contract_id"?: string | null,"created_at"?: string,"dedupe_key"?: string | null,"id"?: string,"kind"?: string,"last_warning_contract_id"?: never,"payload"?: NonNullable<Json>,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["notification_status"],"tried_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_contract_id_user_id_fkey"
      columns: ["contract_id","user_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"pool_candidates": {
                  Row: {
                    "detail": string,"difficulty": Database["public"]['Enums']["difficulty"] | null,"id": string,"refreshed_at": string,"source": string,"tags": (string)[],"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "detail"?: string,"difficulty"?: Database["public"]['Enums']["difficulty"] | null,"id": string,"refreshed_at"?: string,"source": string,"tags"?: (string)[],"title": string
                  }
                  Update: {
                    "detail"?: string,"difficulty"?: Database["public"]['Enums']["difficulty"] | null,"id"?: string,"refreshed_at"?: string,"source"?: string,"tags"?: (string)[],"title"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "age_confirmed": boolean,"created_at": string,"display_name": string | null,"id": string,"locale": Database["public"]['Enums']["locale"],"timezone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "age_confirmed"?: boolean,"created_at"?: string,"display_name"?: string | null,"id": string,"locale"?: Database["public"]['Enums']["locale"],"timezone": string
                  }
                  Update: {
                    "age_confirmed"?: boolean,"created_at"?: string,"display_name"?: string | null,"id"?: string,"locale"?: Database["public"]['Enums']["locale"],"timezone"?: string
                  }
                  Relationships: [
                    
                  ]
                },"protected_blocks": {
                  Row: {
                    "contract_id": string,"end_time": string,"id": string,"label": string | null,"start_time": string,"user_id": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "contract_id": string,"end_time": string,"id"?: string,"label"?: string | null,"start_time": string,"user_id": string,"weekday": number
                  }
                  Update: {
                    "contract_id"?: string,"end_time"?: string,"id"?: string,"label"?: string | null,"start_time"?: string,"user_id"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "protected_blocks_contract_id_user_id_fkey"
      columns: ["contract_id","user_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"quizzes": {
                  Row: {
                    "answers": Json | null,"created_at": string,"id": string,"items": NonNullable<Json>,"model": string | null,"passed": boolean | null,"prompt_version": string | null,"question_started_at": string | null,"responses": NonNullable<Json>,"revision": number,"score": number | null,"task_id": string,"user_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "answers"?: Json | null,"created_at"?: string,"id"?: string,"items": NonNullable<Json>,"model"?: string | null,"passed"?: boolean | null,"prompt_version"?: string | null,"question_started_at"?: string | null,"responses"?: NonNullable<Json>,"revision"?: number,"score"?: number | null,"task_id": string,"user_id": string,"version": number
                  }
                  Update: {
                    "answers"?: Json | null,"created_at"?: string,"id"?: string,"items"?: NonNullable<Json>,"model"?: string | null,"passed"?: boolean | null,"prompt_version"?: string | null,"question_started_at"?: string | null,"responses"?: NonNullable<Json>,"revision"?: number,"score"?: number | null,"task_id"?: string,"user_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "quizzes_task_id_user_id_fkey"
      columns: ["task_id","user_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"rest_days": {
                  Row: {
                    "contract_id": string,"date": string,"id": string,"kind": Database["public"]['Enums']["rest_kind"],"requested_at": string,"status": Database["public"]['Enums']["rest_status"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contract_id": string,"date": string,"id"?: string,"kind": Database["public"]['Enums']["rest_kind"],"requested_at": string,"status"?: Database["public"]['Enums']["rest_status"],"user_id": string
                  }
                  Update: {
                    "contract_id"?: string,"date"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["rest_kind"],"requested_at"?: string,"status"?: Database["public"]['Enums']["rest_status"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rest_days_contract_id_user_id_fkey"
      columns: ["contract_id","user_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"roadmap_weeks": {
                  Row: {
                    "contract_id": string,"id": string,"model": string | null,"objectives": NonNullable<Json>,"prompt_version": string | null,"status": string,"user_id": string,"week_index": number
                  }
                  ComputedFields: never
                  Insert: {
                    "contract_id": string,"id"?: string,"model"?: string | null,"objectives": NonNullable<Json>,"prompt_version"?: string | null,"status"?: string,"user_id": string,"week_index": number
                  }
                  Update: {
                    "contract_id"?: string,"id"?: string,"model"?: string | null,"objectives"?: NonNullable<Json>,"prompt_version"?: string | null,"status"?: string,"user_id"?: string,"week_index"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "roadmap_weeks_contract_id_user_id_fkey"
      columns: ["contract_id","user_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"schedule_windows": {
                  Row: {
                    "contract_id": string,"end_time": string,"id": string,"start_time": string,"user_id": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "contract_id": string,"end_time": string,"id"?: string,"start_time": string,"user_id": string,"weekday": number
                  }
                  Update: {
                    "contract_id"?: string,"end_time"?: string,"id"?: string,"start_time"?: string,"user_id"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "schedule_windows_contract_id_user_id_fkey"
      columns: ["contract_id","user_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"sessions": {
                  Row: {
                    "ended_at": string | null,"id": string,"overtime_at": string | null,"started_at": string,"task_id": string,"user_id": string,"violation_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "ended_at"?: string | null,"id"?: string,"overtime_at"?: string | null,"started_at": string,"task_id": string,"user_id": string,"violation_count"?: number
                  }
                  Update: {
                    "ended_at"?: string | null,"id"?: string,"overtime_at"?: string | null,"started_at"?: string,"task_id"?: string,"user_id"?: string,"violation_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sessions_task_id_user_id_fkey"
      columns: ["task_id","user_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"submissions": {
                  Row: {
                    "attempt_no": number,"feedback": string | null,"grade_after": string | null,"grade_tries": number,"id": string,"kind": string | null,"payload": Json | null,"results": NonNullable<Json>,"score": number | null,"storage_path": string | null,"submitted_at": string,"task_id": string,"user_id": string,"verdict": Database["public"]['Enums']["verdict"] | null,"verdict_at": string | null,"verifier": string | null,"verify": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "attempt_no": number,"feedback"?: string | null,"grade_after"?: string | null,"grade_tries"?: number,"id"?: string,"kind"?: string | null,"payload"?: Json | null,"results"?: NonNullable<Json>,"score"?: number | null,"storage_path"?: string | null,"submitted_at": string,"task_id": string,"user_id": string,"verdict"?: Database["public"]['Enums']["verdict"] | null,"verdict_at"?: string | null,"verifier"?: string | null,"verify"?: NonNullable<Json>
                  }
                  Update: {
                    "attempt_no"?: number,"feedback"?: string | null,"grade_after"?: string | null,"grade_tries"?: number,"id"?: string,"kind"?: string | null,"payload"?: Json | null,"results"?: NonNullable<Json>,"score"?: number | null,"storage_path"?: string | null,"submitted_at"?: string,"task_id"?: string,"user_id"?: string,"verdict"?: Database["public"]['Enums']["verdict"] | null,"verdict_at"?: string | null,"verifier"?: string | null,"verify"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "submissions_task_id_user_id_fkey"
      columns: ["task_id","user_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"tasks": {
                  Row: {
                    "acceptance": NonNullable<Json>,"allowed_domains": (string)[],"attempts": number,"cancel_reason": Database["public"]['Enums']["cancel_reason"] | null,"candidate_id": string | null,"contract_id": string,"created_at": string,"date": string,"debt_since": string | null,"difficulty": Database["public"]['Enums']["difficulty"] | null,"due_at": string | null,"id": string,"instructions": NonNullable<Json>,"is_debt": boolean,"model": string | null,"origin_task_id": string | null,"passed_at": string | null,"prompt_version": string | null,"quiz_version": number,"session_code": string | null,"started_at": string | null,"status": Database["public"]['Enums']["task_status"],"task_type": string,"timebox_min": number,"title": string,"user_id": string,"verify": NonNullable<Json>,"why": string | null,"window_id": string | null,"work_after": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "acceptance"?: NonNullable<Json>,"allowed_domains"?: (string)[],"attempts"?: number,"cancel_reason"?: Database["public"]['Enums']["cancel_reason"] | null,"candidate_id"?: string | null,"contract_id": string,"created_at"?: string,"date": string,"debt_since"?: string | null,"difficulty"?: Database["public"]['Enums']["difficulty"] | null,"due_at"?: string | null,"id"?: string,"instructions"?: NonNullable<Json>,"is_debt"?: boolean,"model"?: string | null,"origin_task_id"?: string | null,"passed_at"?: string | null,"prompt_version"?: string | null,"quiz_version"?: number,"session_code"?: string | null,"started_at"?: string | null,"status"?: Database["public"]['Enums']["task_status"],"task_type": string,"timebox_min": number,"title": string,"user_id": string,"verify"?: NonNullable<Json>,"why"?: string | null,"window_id"?: string | null,"work_after"?: string | null
                  }
                  Update: {
                    "acceptance"?: NonNullable<Json>,"allowed_domains"?: (string)[],"attempts"?: number,"cancel_reason"?: Database["public"]['Enums']["cancel_reason"] | null,"candidate_id"?: string | null,"contract_id"?: string,"created_at"?: string,"date"?: string,"debt_since"?: string | null,"difficulty"?: Database["public"]['Enums']["difficulty"] | null,"due_at"?: string | null,"id"?: string,"instructions"?: NonNullable<Json>,"is_debt"?: boolean,"model"?: string | null,"origin_task_id"?: string | null,"passed_at"?: string | null,"prompt_version"?: string | null,"quiz_version"?: number,"session_code"?: string | null,"started_at"?: string | null,"status"?: Database["public"]['Enums']["task_status"],"task_type"?: string,"timebox_min"?: number,"title"?: string,"user_id"?: string,"verify"?: NonNullable<Json>,"why"?: string | null,"window_id"?: string | null,"work_after"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "tasks_contract_id_user_id_fkey"
      columns: ["contract_id","user_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "tasks_origin_task_id_user_id_fkey"
      columns: ["origin_task_id","user_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"timezone_changes": {
                  Row: {
                    "effective_at": string,"from_tz": string,"id": string,"requested_at": string,"to_tz": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "effective_at": string,"from_tz": string,"id"?: string,"requested_at": string,"to_tz": string,"user_id": string
                  }
                  Update: {
                    "effective_at"?: string,"from_tz"?: string,"id"?: string,"requested_at"?: string,"to_tz"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"unlocks": {
                  Row: {
                    "eligible_at": string,"expires_at": string | null,"granted_at": string | null,"id": string,"kind": Database["public"]['Enums']["unlock_kind"],"requested_at": string,"status": Database["public"]['Enums']["unlock_status"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "eligible_at": string,"expires_at"?: string | null,"granted_at"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["unlock_kind"],"requested_at": string,"status"?: Database["public"]['Enums']["unlock_status"],"user_id": string
                  }
                  Update: {
                    "eligible_at"?: string,"expires_at"?: string | null,"granted_at"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["unlock_kind"],"requested_at"?: string,"status"?: Database["public"]['Enums']["unlock_status"],"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"usage_daily": {
                  Row: {
                    "budget_used_min": number,"date": string,"distraction_minutes": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "budget_used_min"?: number,"date": string,"distraction_minutes"?: number,"user_id": string
                  }
                  Update: {
                    "budget_used_min"?: number,"date"?: string,"distraction_minutes"?: number,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"violations": {
                  Row: {
                    "at": string,"domain": string | null,"gap_started_at": string | null,"id": string,"kind": Database["public"]['Enums']["violation_kind"],"session_id": string | null,"user_id": string,"window_date": string | null,"window_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "at": string,"domain"?: string | null,"gap_started_at"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["violation_kind"],"session_id"?: string | null,"user_id": string,"window_date"?: string | null,"window_id"?: string | null
                  }
                  Update: {
                    "at"?: string,"domain"?: string | null,"gap_started_at"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["violation_kind"],"session_id"?: string | null,"user_id"?: string,"window_date"?: string | null,"window_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "violations_session_id_user_id_fkey"
      columns: ["session_id","user_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"weekly_reports": {
                  Row: {
                    "forecast": Json | null,"id": string,"message": string | null,"stats": NonNullable<Json>,"user_id": string,"week_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "forecast"?: Json | null,"id"?: string,"message"?: string | null,"stats": NonNullable<Json>,"user_id": string,"week_start": string
                  }
                  Update: {
                    "forecast"?: Json | null,"id"?: string,"message"?: string | null,"stats"?: NonNullable<Json>,"user_id"?: string,"week_start"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "abandon_contract":
{ Args: { "p_contract_id": string,"p_heartbeat": string,"p_now": string,"p_revision": number,"p_seen_since": string }; Returns: boolean
                           },
"claim_emails":
{ Args: { "p_days": number,"p_limit": number,"p_now": string,"p_since": string,"p_tried_before": string }; Returns: Json
                           },
"claim_plan":
{ Args: { "p_contract_id": string,"p_date": string,"p_now": string,"p_until": string }; Returns: boolean
                           },
"clear_derived":
{ Args: { "p_contract_id": string,"p_roadmap": boolean,"p_user_id": string }; Returns: boolean
                           },
"connect_device":
{ Args: { "p_device_id": string,"p_max": number,"p_now": string,"p_token_hash": string,"p_uninstall_hash": string,"p_user_id": string }; Returns: string
                           },
"contract_json":
{ Args: { "c": Omit<Database["public"]['Tables']["contracts"]['Row'], Database["public"]['Tables']["contracts"]['ComputedFields']> }; Returns: Json
                           },
"day_json":
{ Args: { "d": Omit<Database["public"]['Tables']["day_plans"]['Row'], Database["public"]['Tables']["day_plans"]['ComputedFields']> }; Returns: Json
                           },
"device_beat":
{ Args: { "p_device_id": string,"p_gap_started_at": string,"p_now": string }; Returns: undefined
                           },
"device_seen":
{ Args: { "p_incognito": boolean,"p_now": string,"p_token_hash": string }; Returns: {
              "device_id": string,"heartbeat_before": string,"user_id": string
            }[]
                           },
"due_days":
{ Args: { "p_guard": number,"p_guard_until": string,"p_late_since": string,"p_now": string,"p_plan": number,"p_settle": number }; Returns: {
              "contract_id": string,"kind": string
            }[]
                           },
"due_grading":
{ Args: { "p_fresh": string,"p_limit": number,"p_now": string,"p_overdue": string }; Returns: {
              "attempt_no": number,"closing": boolean,"kind": string,"task_id": string,"user_id": string
            }[]
                           },
"end_contract":
{ Args: { "p_contract_id": string,"p_discipline": Json,"p_revision": number,"p_status": Database["public"]['Enums']["contract_status"],"p_token_hash": string,"p_warned_at": string }; Returns: boolean
                           },
"enqueue_notification":
{ Args: { "p_contract_id": string,"p_key": string,"p_kind": string,"p_payload": Json }; Returns: boolean
                           },
"exit_work":
{ Args: { "p_at": string,"p_contract_id": string,"p_days": number }; Returns: Json
                           },
"extend_deadline":
{ Args: { "p_contract_id": string,"p_deadline": string,"p_old_deadline": string,"p_user_id": string,"p_weeks": Json }; Returns: boolean
                           },
"finish_emails":
{ Args: { "p_now": string,"p_rows": Json }; Returns: undefined
                           },
"load_due_changes":
{ Args: { "p_limit": number,"p_now": string }; Returns: Json
                           },
"load_exit":
{ Args: { "p_days": number,"p_now": string,"p_token_hash": string,"p_user_id": string }; Returns: Json
                           },
"load_late":
{ Args: { "p_late_since": string,"p_limit": number,"p_now": string }; Returns: Json
                           },
"load_locks":
{ Args: { "p_device_id": string,"p_since": string,"p_user_id": string }; Returns: Json
                           },
"load_planning":
{ Args: { "p_contract_id": string }; Returns: Json
                           },
"load_settlement":
{ Args: { "p_contract_id": string }; Returns: Json
                           },
"load_silent":
{ Args: { "p_abandon_since": string,"p_gap_since": string,"p_limit": number,"p_missed": number,"p_now": string }; Returns: Json
                           },
"load_terms":
{ Args: { "p_now": string,"p_user_id": string }; Returns: Json
                           },
"load_week_ends":
{ Args: { "p_limit": number,"p_now": string }; Returns: Json
                           },
"load_work":
{ Args: { "p_user_id": string }; Returns: Json
                           },
"orphan_files":
{ Args: { "p_before": string,"p_limit": number }; Returns: Json
                           },
"record_budget":
{ Args: { "p_date": string,"p_device_id": string,"p_minutes": number }; Returns: undefined
                           },
"record_violations":
{ Args: { "p_at": string,"p_rows": Json }; Returns: undefined
                           },
"save_blocklist":
{ Args: { "p_block_mode": Database["public"]['Enums']["block_mode"],"p_contract_id": string,"p_custom": (string)[],"p_presets": (string)[],"p_user_id": string,"p_whitelist": (string)[] }; Returns: boolean
                           },
"save_changes":
{ Args: { "p_applied_at": string,"p_contract_id": string,"p_feasibility": Json,"p_ids": (string)[],"p_revision": number }; Returns: boolean
                           },
"save_plan":
{ Args: { "p_contract_id": string,"p_date": string,"p_day": Json,"p_planned_at": string,"p_quota": number,"p_tasks": Json }; Returns: boolean
                           },
"save_reports":
{ Args: { "p_rows": Json }; Returns: number
                           },
"save_roadmap":
{ Args: { "p_contract_id": string,"p_model": string,"p_prompt": string,"p_user_id": string,"p_weeks": Json }; Returns: boolean
                           },
"save_schedule":
{ Args: { "p_blocks": Json,"p_contract_id": string,"p_user_id": string,"p_windows": Json }; Returns: boolean
                           },
"save_settlement":
{ Args: { "p_contract_id": string,"p_patch": Json,"p_revision": number }; Returns: boolean
                           },
"save_terms":
{ Args: { "p_contract_id": string,"p_patch": Json,"p_revision": number }; Returns: boolean
                           },
"save_unlock":
{ Args: { "p_contract_id": string,"p_patch": Json,"p_revision": number }; Returns: boolean
                           },
"save_work":
{ Args: { "p_contract_id": string,"p_patch": Json,"p_revision": number }; Returns: boolean
                           },
"sign_contract":
{ Args: { "p_contract_id": string,"p_day": Json,"p_read": Json,"p_terms": Json,"p_user_id": string,"p_weeks": Json }; Returns: boolean
                           },
"take_ai_call":
{ Args: { "p_day": string,"p_limit": number,"p_user_id": string }; Returns: boolean
                           },
"user_files":
{ Args: { "p_limit": number,"p_user_id": string }; Returns: Json
                           },
"worked_days":
{ Args: { "p_contract_id": string,"p_until": string }; Returns: Json
                           }
          }
          Enums: {
            "appeal_result": "won"|"lost","block_mode": "blacklist"|"whitelist","cancel_reason": "sick"|"bankrupt"|"appeal","change_group": "schedule"|"blocking","change_kind": "tighten"|"relax","connection_provider": "leetcode"|"github"|"codeforces","contract_status": "draft"|"active"|"terminated"|"abandoned","device_kind": "extension","difficulty": "easy"|"medium"|"hard","discipline_kind": "bankruptcy"|"emergency_unlock"|"abandoned"|"sick_day","ledger_reason": "unfinished"|"failed"|"paid"|"bankrupt"|"appeal","locale": "vi"|"en","lockdown_kind": "bankrupt"|"voluntary","notification_status": "pending"|"sent"|"failed"|"suppressed","rest_kind": "planned"|"sick","rest_status": "approved"|"cancelled","task_status": "scheduled"|"active"|"submitted"|"passed"|"failed"|"cancelled","unlock_kind": "emergency","unlock_status": "pending"|"granted"|"expired","verdict": "pass"|"fail","violation_kind": "off_task"|"late_start"|"heartbeat_gap"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "appeal_result": ["won", "lost"],"block_mode": ["blacklist", "whitelist"],"cancel_reason": ["sick", "bankrupt", "appeal"],"change_group": ["schedule", "blocking"],"change_kind": ["tighten", "relax"],"connection_provider": ["leetcode", "github", "codeforces"],"contract_status": ["draft", "active", "terminated", "abandoned"],"device_kind": ["extension"],"difficulty": ["easy", "medium", "hard"],"discipline_kind": ["bankruptcy", "emergency_unlock", "abandoned", "sick_day"],"ledger_reason": ["unfinished", "failed", "paid", "bankrupt", "appeal"],"locale": ["vi", "en"],"lockdown_kind": ["bankrupt", "voluntary"],"notification_status": ["pending", "sent", "failed", "suppressed"],"rest_kind": ["planned", "sick"],"rest_status": ["approved", "cancelled"],"task_status": ["scheduled", "active", "submitted", "passed", "failed", "cancelled"],"unlock_kind": ["emergency"],"unlock_status": ["pending", "granted", "expired"],"verdict": ["pass", "fail"],"violation_kind": ["off_task", "late_start", "heartbeat_gap"]
          }
        }
} as const
