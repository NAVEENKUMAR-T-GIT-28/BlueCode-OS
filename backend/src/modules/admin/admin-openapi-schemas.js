export const adminRows = {
  "admin_workspace_directory": {
    "type": "object",
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid",
        "nullable": true
      },
      "company_name": {
        "type": "string",
        "nullable": true
      },
      "product": {
        "type": "string",
        "nullable": true
      },
      "geography": {
        "type": "string",
        "nullable": true
      },
      "status": {
        "type": "string",
        "nullable": true
      },
      "created_at": {
        "type": "string",
        "format": "date-time",
        "nullable": true
      },
      "founder_id": {
        "type": "string",
        "format": "uuid",
        "nullable": true
      },
      "founder_name": {
        "type": "string",
        "nullable": true
      },
      "founder_email": {
        "type": "string",
        "nullable": true
      },
      "plan_code": {
        "type": "string",
        "nullable": true
      },
      "subscription_status": {
        "type": "string",
        "nullable": true
      }
    }
  },
  "admin_user_directory": {
    "type": "object",
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid",
        "nullable": true
      },
      "name": {
        "type": "string",
        "nullable": true
      },
      "email": {
        "type": "string",
        "nullable": true
      },
      "role": {
        "type": "string",
        "nullable": true
      },
      "created_at": {
        "type": "string",
        "format": "date-time",
        "nullable": true
      },
      "last_login_at": {
        "type": "string",
        "format": "date-time",
        "nullable": true
      },
      "startup_id": {
        "type": "string",
        "format": "uuid",
        "nullable": true
      },
      "company_name": {
        "type": "string",
        "nullable": true
      },
      "status": {
        "type": "string",
        "nullable": true
      },
      "plan_code": {
        "type": "string",
        "nullable": true
      },
      "subscription_status": {
        "type": "string",
        "nullable": true
      }
    }
  },
  "plans": {
    "type": "object",
    "properties": {
      "code": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "price_inr": {
        "type": "integer"
      },
      "max_users": {
        "type": "integer"
      },
      "max_icps": {
        "type": "integer"
      },
      "max_prospects": {
        "type": "integer"
      },
      "max_qualified_leads": {
        "type": "integer"
      },
      "max_dm_searches": {
        "type": "integer"
      },
      "max_initial_emails": {
        "type": "integer"
      },
      "max_first_follow_ups": {
        "type": "integer"
      },
      "max_second_follow_ups": {
        "type": "integer"
      },
      "max_emails": {
        "type": "integer"
      },
      "api_cost_cap_inr": {
        "type": "integer"
      },
      "duration_days": {
        "type": "integer",
        "nullable": true
      },
      "monthly_template_approvals": {
        "type": "integer"
      }
    }
  },
  "subscriptions": {
    "type": "object",
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "startup_id": {
        "type": "string",
        "format": "uuid"
      },
      "plan_code": {
        "type": "string"
      },
      "status": {
        "type": "string"
      },
      "started_at": {
        "type": "string",
        "format": "date-time"
      },
      "ends_at": {
        "type": "string",
        "format": "date-time",
        "nullable": true
      },
      "created_at": {
        "type": "string",
        "format": "date-time"
      }
    }
  },
  "activities": {
    "type": "object",
    "properties": {
      "id": {
        "type": "integer"
      },
      "startup_id": {
        "type": "string",
        "format": "uuid"
      },
      "user_id": {
        "type": "string",
        "format": "uuid",
        "nullable": true
      },
      "kind": {
        "type": "string"
      },
      "created_at": {
        "type": "string",
        "format": "date-time"
      }
    }
  },
  "prospects": {
    "type": "object",
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "startup_id": {
        "type": "string",
        "format": "uuid"
      },
      "company": {
        "type": "string"
      },
      "icp_fit_score": {
        "type": "integer",
        "nullable": true
      },
      "priority": {
        "type": "string",
        "nullable": true
      },
      "pipeline_status": {
        "type": "string"
      },
      "created_at": {
        "type": "string",
        "format": "date-time"
      }
    }
  },
  "usage_events": {
    "type": "object",
    "properties": {
      "id": {
        "type": "integer"
      },
      "startup_id": {
        "type": "string",
        "format": "uuid"
      },
      "user_id": {
        "type": "string",
        "format": "uuid",
        "nullable": true
      },
      "kind": {
        "type": "string"
      },
      "units": {
        "type": "integer"
      },
      "outcome": {"type":"string","enum":["pending","confirmed","failed","uncertain"]},
      "cost_inr": {
        "nullable": true, "type": "number"
      },
      "created_at": {
        "type": "string",
        "format": "date-time"
      }
    }
  },
  "mail_messages": {
    "type": "object",
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "startup_id": {
        "type": "string",
        "format": "uuid"
      },
      "outreach_id": {
        "type": "string",
        "format": "uuid",
        "nullable": true
      },
      "submission": {
        "type": "string"
      },
      "created_at": {
        "type": "string",
        "format": "date-time"
      }
    }
  },
  "campaign_templates": {
    "type": "object",
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "startup_id": {
        "type": "string",
        "format": "uuid"
      },
      "founder_id": {
        "type": "string",
        "format": "uuid"
      },
      "cycle": {
        "type": "string",
        "format": "date-time"
      },
      "approved_at": {
        "type": "string",
        "format": "date-time"
      }
    }
  },
  "campaign_deliveries": {
    "type": "object",
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "startup_id": {
        "type": "string",
        "format": "uuid"
      },
      "template_id": {
        "type": "string",
        "format": "uuid"
      },
      "prospect_id": {
        "type": "string",
        "format": "uuid"
      },
      "status": {
        "type": "string"
      },
      "created_at": {
        "type": "string",
        "format": "date-time"
      }
    }
  },
  "followup_sequences": {
    "type": "object",
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "startup_id": {
        "type": "string",
        "format": "uuid"
      },
      "outreach_id": {
        "type": "string",
        "format": "uuid"
      },
      "status": {
        "type": "string"
      },
      "stage": {
        "type": "integer"
      },
      "original_sent_at": {
        "type": "string",
        "format": "date-time"
      },
      "next_at": {
        "type": "string",
        "format": "date-time",
        "nullable": true
      }
    }
  },
  "hunter_requests": {
    "type": "object",
    "properties": {
      "id": {
        "type": "integer"
      },
      "startup_id": {
        "type": "string",
        "format": "uuid"
      },
      "operation": {
        "type": "string"
      },
      "requested_at": {
        "type": "string",
        "format": "date-time"
      },
      "http_status": {
        "type": "integer",
        "nullable": true
      },
      "reported_credits": {
        "type": "number",
        "nullable": true
      }
    }
  },
  "audit_events": {
    "type": "object",
    "properties": {
      "id": {
        "type": "integer"
      },
      "startup_id": {
        "type": "string",
        "format": "uuid",
        "nullable": true
      },
      "user_id": {
        "type": "string",
        "format": "uuid",
        "nullable": true
      },
      "action": {
        "type": "string"
      },
      "created_at": {
        "type": "string",
        "format": "date-time"
      }
    }
  },
  "admin_audit_events": {
    "type": "object",
    "properties": {
      "id": {
        "type": "integer"
      },
      "admin_user_id": {
        "type": "string",
        "format": "uuid",
        "nullable": true
      },
      "action": {
        "type": "string"
      },
      "resource_type": {
        "type": "string",
        "nullable": true
      },
      "resource_id": {
        "type": "string",
        "nullable": true
      },
      "created_at": {
        "type": "string",
        "format": "date-time"
      },
      "actor": {
        "type": "object",
        "nullable": true,
        "properties": {
          "name": {
            "type": "string"
          }
        }
      }
    }
  }
};
