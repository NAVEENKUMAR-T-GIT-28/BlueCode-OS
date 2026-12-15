# API contract handbook

Derived from the reviewed OpenAPI document; route registration and middleware remain authoritative. Missing response schemas are documentation gaps, not permission to invent fields.

## GET /api/dashboard

Read workspace dashboard

Founder overview. The actions view returns only counts, active entitlement and pipeline stages for review. It does not authorize execution.

**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "view",
    "in": "query",
    "schema": {
      "type": "string",
      "enum": [
        "founder",
        "actions"
      ]
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Read workspace dashboard"
  },
  "default": {
    "description": "Request rejected"
  }
}
```


## GET /api/pipeline

Read workspace pipeline



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "filter",
    "in": "query",
    "schema": {
      "type": "string",
      "enum": [
        "all",
        "positive",
        "booking",
        "booked",
        "contacted",
        "followup"
      ]
    }
  },
  {
    "name": "page",
    "in": "query",
    "schema": {
      "type": "integer",
      "minimum": 1,
      "maximum": 100000,
      "default": 1
    }
  },
  {
    "name": "limit",
    "in": "query",
    "schema": {
      "type": "integer",
      "minimum": 1,
      "maximum": 100,
      "default": 25
    }
  },
  {
    "name": "q",
    "in": "query",
    "schema": {
      "type": "string",
      "maxLength": 200
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Read workspace pipeline"
  },
  "default": {
    "description": "Request rejected"
  }
}
```


## GET /api/reports

Read workspace reports

Compatibility period is validated but never selects a custom date range. Server gates the completed trial window. Paid monthly reports remain unavailable.

**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "type",
    "in": "query",
    "schema": {
      "type": "string",
      "enum": [
        "pilot",
        "monthly"
      ]
    }
  },
  {
    "name": "period",
    "in": "query",
    "schema": {
      "type": "integer",
      "minimum": 1,
      "maximum": 90,
      "default": 30
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Read workspace reports"
  },
  "default": {
    "description": "Request rejected"
  }
}
```


## GET /api/follow-ups

List follow-up stages



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "stage",
    "in": "query",
    "schema": {
      "type": "integer",
      "enum": [
        1,
        2
      ]
    }
  },
  {
    "name": "view",
    "in": "query",
    "schema": {
      "type": "string",
      "enum": [
        "all",
        "due"
      ]
    }
  },
  {
    "name": "limit",
    "in": "query",
    "schema": {
      "type": "integer",
      "minimum": 1,
      "maximum": 100,
      "default": 20
    }
  },
  {
    "name": "offset",
    "in": "query",
    "schema": {
      "type": "integer",
      "minimum": 0,
      "default": 0
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "List follow-up stages"
  },
  "default": {
    "description": "Request rejected"
  }
}
```


## GET /api/follow-ups/automation/status

Read queue timing



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[]
```

**responses**

```json
{
  "200": {
    "description": "Read queue timing"
  },
  "default": {
    "description": "Request rejected"
  }
}
```


## GET /api/follow-ups/{id}

Read sent history and sequence



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "id",
    "in": "path",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Read sent history and sequence"
  },
  "default": {
    "description": "Request rejected"
  }
}
```


## PATCH /api/follow-ups/{id}

Manage current revision or authorize a follow-up



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "id",
    "in": "path",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**requestBody**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "required": [
          "action",
          "stage",
          "revisionId"
        ],
        "properties": {
          "action": {
            "type": "string",
            "enum": [
              "generate",
              "edit",
              "approve",
              "send",
              "pause",
              "resume",
              "cancel"
            ]
          },
          "stage": {
            "type": "integer",
            "minimum": 1,
            "maximum": 2
          },
          "revisionId": {
            "type": "string",
            "nullable": true,
            "format": "uuid"
          },
          "body": {
            "type": "string",
            "minLength": 1,
            "maxLength": 10000
          },
          "requestId": {
            "type": "string",
            "format": "uuid"
          },
          "confirm": {
            "type": "boolean",
            "enum": [
              true
            ]
          }
        },
        "additionalProperties": false,
        "oneOf": [
          {
            "properties": {
              "action": {
                "enum": [
                  "generate"
                ]
              }
            },
            "required": [
              "action",
              "requestId"
            ]
          },
          {
            "properties": {
              "action": {
                "enum": [
                  "edit"
                ]
              }
            },
            "required": [
              "action",
              "body"
            ]
          },
          {
            "properties": {
              "action": {
                "enum": [
                  "send"
                ]
              }
            },
            "required": [
              "action",
              "confirm"
            ]
          },
          {
            "properties": {
              "action": {
                "enum": [
                  "approve",
                  "pause",
                  "resume",
                  "cancel"
                ]
              }
            },
            "required": [
              "action"
            ]
          }
        ]
      }
    }
  }
}
```

**responses**

```json
{
  "200": {
    "description": "Manage current revision or authorize a follow-up"
  },
  "default": {
    "description": "Request rejected"
  }
}
```


## GET /api/outreach

List workspace drafts



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[]
```

**responses**

```json
{
  "200": {
    "description": "List workspace drafts"
  },
  "default": {
    "description": "Request rejected"
  }
}
```


## GET /api/outreach/{id}

Review draft revisions and message history



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "id",
    "in": "path",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Review draft revisions and message history"
  },
  "default": {
    "description": "Request rejected"
  }
}
```


## POST /api/outreach/generate

Generate one to ten drafts



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**requestBody**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "properties": {
          "requestKey": {
            "type": "string",
            "format": "uuid"
          },
          "selections": {
            "type": "array",
            "minItems": 1,
            "maxItems": 10,
            "items": {
              "type": "object",
              "properties": {
                "evaluationId": {
                  "type": "string",
                  "format": "uuid"
                },
                "contactId": {
                  "type": "string",
                  "format": "uuid"
                }
              },
              "required": [
                "evaluationId",
                "contactId"
              ],
              "additionalProperties": false
            }
          },
          "tone": {
            "type": "string",
            "enum": [
              "professional",
              "conversational",
              "friendly",
              "direct"
            ]
          },
          "instructions": {
            "type": "string",
            "maxLength": 1500
          },
          "template": {
            "type": "string",
            "enum": [
              "default",
              "product introduction",
              "problem–solution",
              "custom"
            ]
          },
          "length": {
            "type": "string",
            "enum": [
              "short",
              "standard",
              "detailed"
            ]
          },
          "callToAction": {
            "type": "string",
            "enum": [
              "discovery_conversation",
              "reply",
              "booking"
            ]
          }
        },
        "required": [
          "requestKey",
          "selections"
        ],
        "additionalProperties": false
      }
    }
  }
}
```

**responses**

```json
{
  "201": {
    "description": "Generate one to ten drafts"
  },
  "default": {
    "description": "Request rejected"
  }
}
```


## POST /api/outreach/revisions

Edit, regenerate, approve, revoke or explicitly send a revision



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**requestBody**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "properties": {
          "outreachId": {
            "type": "string",
            "format": "uuid",
            "description": "Required for regenerate, paired with the current unapproved initial revision."
          },
          "requestId": {
            "type": "string",
            "format": "uuid",
            "description": "Required for regenerate. Reuse on retry. No approval or send authorization."
          },
          "revisionId": {
            "type": "string",
            "format": "uuid"
          },
          "action": {
            "type": "string",
            "enum": [
              "edit",
              "regenerate",
              "approve",
              "revoke",
              "enqueue"
            ]
          },
          "subject": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "body": {
            "type": "string",
            "minLength": 1,
            "maxLength": 20000
          },
          "confirm": {
            "type": "boolean",
            "enum": [
              true
            ]
          }
        },
        "required": [
          "revisionId",
          "action"
        ],
        "additionalProperties": false,
        "oneOf": [
          {
            "properties": {
              "action": {
                "enum": [
                  "regenerate"
                ]
              },
              "outreachId": {},
              "requestId": {},
              "revisionId": {}
            },
            "required": [
              "action",
              "outreachId",
              "requestId"
            ],
            "additionalProperties": false,
            "type": "object"
          },
          {
            "properties": {
              "action": {
                "enum": [
                  "edit"
                ]
              },
              "subject": {},
              "body": {},
              "revisionId": {}
            },
            "required": [
              "action",
              "subject",
              "body"
            ],
            "additionalProperties": false,
            "type": "object"
          },
          {
            "properties": {
              "action": {
                "enum": [
                  "enqueue"
                ]
              },
              "confirm": {},
              "revisionId": {}
            },
            "required": [
              "action",
              "confirm"
            ],
            "additionalProperties": false,
            "type": "object"
          },
          {
            "properties": {
              "action": {
                "enum": [
                  "approve",
                  "revoke"
                ]
              },
              "revisionId": {}
            },
            "required": [
              "action"
            ],
            "additionalProperties": false,
            "type": "object"
          }
        ]
      }
    }
  }
}
```

**responses**

```json
{
  "200": {
    "description": "Edit, regenerate, approve, revoke or explicitly send a revision"
  },
  "default": {
    "description": "Request rejected"
  }
}
```


## POST /api/outreach/messages/{id}/sync

Synchronize a thread or explicitly reply



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "id",
    "in": "path",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**requestBody**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "properties": {
          "action": {
            "type": "string",
            "enum": [
              "reply"
            ]
          },
          "confirm": {
            "type": "boolean",
            "enum": [
              true
            ]
          },
          "body": {
            "type": "string",
            "minLength": 1,
            "maxLength": 10000
          },
          "eventKey": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "requestId": {
            "type": "string",
            "format": "uuid"
          }
        },
        "additionalProperties": false,
        "oneOf": [
          {
            "maxProperties": 0
          },
          {
            "required": [
              "action",
              "confirm",
              "body",
              "eventKey",
              "requestId"
            ]
          }
        ]
      }
    }
  }
}
```

**responses**

```json
{
  "200": {
    "description": "Synchronize a thread or explicitly reply"
  },
  "default": {
    "description": "Request rejected"
  }
}
```


## GET /api/mail/track/open/{token}.gif

Observe pixel load



**security**

```json
[]
```

**parameters**

```json
[
  {
    "name": "token",
    "in": "path",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Observe pixel load"
  },
  "default": {
    "description": "Request rejected"
  }
}
```


## GET /api/mail/track/click/{token}/{link}

Redirect stored link



**security**

```json
[]
```

**parameters**

```json
[
  {
    "name": "token",
    "in": "path",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "link",
    "in": "path",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**responses**

```json
{
  "302": {
    "description": "Redirect stored link"
  },
  "default": {
    "description": "Request rejected"
  }
}
```


## GET /api/outreach/track/open/{token}.gif

Observe pixel load



**security**

```json
[]
```

**parameters**

```json
[
  {
    "name": "token",
    "in": "path",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Observe pixel load"
  },
  "default": {
    "description": "Request rejected"
  }
}
```


## GET /api/outreach/track/click/{token}/{link}

Redirect stored link



**security**

```json
[]
```

**parameters**

```json
[
  {
    "name": "token",
    "in": "path",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "link",
    "in": "path",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**responses**

```json
{
  "302": {
    "description": "Redirect stored link"
  },
  "default": {
    "description": "Request rejected"
  }
}
```


## GET /api/health

Service health



**security**

```json
[]
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "success": {
              "type": "boolean"
            },
            "status": {
              "type": "string"
            },
            "service": {
              "type": "string"
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## GET /api/ready

Database readiness



**security**

```json
[]
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "success": {
              "type": "boolean"
            },
            "status": {
              "type": "string"
            },
            "dependencies": {
              "type": "object",
              "properties": {
                "supabase": {
                  "type": "string"
                },
                "schema": {
                  "type": "string"
                },
                "plans": {
                  "type": "string"
                }
              }
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "503": {
    "description": "Database not ready"
  }
}
```


## POST /api/auth/register

Register Founder

Creates account and session cookies; no trial.

**security**

```json
[]
```

**parameters**

```json
[
  {
    "name": "Origin",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string"
    },
    "description": "Browser supplies an allowed origin. For Scalar mutations add the exact backend origin to CORS_ORIGINS."
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**requestBody**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "properties": {
          "name": {
            "type": "string",
            "minLength": 1,
            "maxLength": 100
          },
          "email": {
            "type": "string",
            "format": "email"
          },
          "password": {
            "type": "string",
            "minLength": 8,
            "format": "password",
            "description": "Maximum 72 UTF-8 bytes"
          },
          "legalConsents": {
            "type": "array",
            "minItems": 4,
            "maxItems": 4,
            "items": {
              "oneOf": [
                {
                  "type": "object",
                  "properties": {
                    "documentId": {
                      "type": "string",
                      "enum": [
                        "terms"
                      ]
                    },
                    "documentTitle": {
                      "type": "string",
                      "enum": [
                        "Platform Terms, Acceptable Use & AI Usage Agreement"
                      ]
                    },
                    "version": {
                      "type": "string",
                      "enum": [
                        "1.0"
                      ]
                    },
                    "sha256": {
                      "type": "string",
                      "enum": [
                        "9b0fa370a341acded1aa45633a320d1ab5f3cbe870bf5bc3647b89bf3e261c8d"
                      ]
                    },
                    "openedAt": {
                      "type": "string",
                      "format": "date-time"
                    },
                    "readAt": {
                      "type": "string",
                      "format": "date-time"
                    },
                    "acceptedAt": {
                      "type": "string",
                      "format": "date-time"
                    },
                    "accepted": {
                      "type": "boolean",
                      "enum": [
                        true
                      ]
                    }
                  },
                  "required": [
                    "documentId",
                    "documentTitle",
                    "version",
                    "sha256",
                    "openedAt",
                    "readAt",
                    "acceptedAt",
                    "accepted"
                  ]
                },
                {
                  "type": "object",
                  "properties": {
                    "documentId": {
                      "type": "string",
                      "enum": [
                        "privacy"
                      ]
                    },
                    "documentTitle": {
                      "type": "string",
                      "enum": [
                        "Privacy Notice, Data Processing & Data Retention Agreement"
                      ]
                    },
                    "version": {
                      "type": "string",
                      "enum": [
                        "2026-12-02"
                      ]
                    },
                    "sha256": {
                      "type": "string",
                      "enum": [
                        "cc8a35625914cf834cb492972f7ef3bc317b7ad3368b5aa8c43aba52f365f187"
                      ]
                    },
                    "openedAt": {
                      "type": "string",
                      "format": "date-time"
                    },
                    "readAt": {
                      "type": "string",
                      "format": "date-time"
                    },
                    "acceptedAt": {
                      "type": "string",
                      "format": "date-time"
                    },
                    "accepted": {
                      "type": "boolean",
                      "enum": [
                        true
                      ]
                    }
                  },
                  "required": [
                    "documentId",
                    "documentTitle",
                    "version",
                    "sha256",
                    "openedAt",
                    "readAt",
                    "acceptedAt",
                    "accepted"
                  ]
                },
                {
                  "type": "object",
                  "properties": {
                    "documentId": {
                      "type": "string",
                      "enum": [
                        "email"
                      ]
                    },
                    "documentTitle": {
                      "type": "string",
                      "enum": [
                        "Email Outreach Authorisation & Customer Declaration"
                      ]
                    },
                    "version": {
                      "type": "string",
                      "enum": [
                        "2026-12-02"
                      ]
                    },
                    "sha256": {
                      "type": "string",
                      "enum": [
                        "e3e3f4dae5639a09b85c6722580758238ae1ce7987ca8bc5fb9da5a86e8ee594"
                      ]
                    },
                    "openedAt": {
                      "type": "string",
                      "format": "date-time"
                    },
                    "readAt": {
                      "type": "string",
                      "format": "date-time"
                    },
                    "acceptedAt": {
                      "type": "string",
                      "format": "date-time"
                    },
                    "accepted": {
                      "type": "boolean",
                      "enum": [
                        true
                      ]
                    }
                  },
                  "required": [
                    "documentId",
                    "documentTitle",
                    "version",
                    "sha256",
                    "openedAt",
                    "readAt",
                    "acceptedAt",
                    "accepted"
                  ]
                },
                {
                  "type": "object",
                  "properties": {
                    "documentId": {
                      "type": "string",
                      "enum": [
                        "billing"
                      ]
                    },
                    "documentTitle": {
                      "type": "string",
                      "enum": [
                        "Subscription, Billing, Cancellation, Refund & Third-Party Service Policy"
                      ]
                    },
                    "version": {
                      "type": "string",
                      "enum": [
                        "2026-12-02"
                      ]
                    },
                    "sha256": {
                      "type": "string",
                      "enum": [
                        "63dba098adc230af625cb27e4940f591f0fcee78b0b5298237fbfb708f6c78f4"
                      ]
                    },
                    "openedAt": {
                      "type": "string",
                      "format": "date-time"
                    },
                    "readAt": {
                      "type": "string",
                      "format": "date-time"
                    },
                    "acceptedAt": {
                      "type": "string",
                      "format": "date-time"
                    },
                    "accepted": {
                      "type": "boolean",
                      "enum": [
                        true
                      ]
                    }
                  },
                  "required": [
                    "documentId",
                    "documentTitle",
                    "version",
                    "sha256",
                    "openedAt",
                    "readAt",
                    "acceptedAt",
                    "accepted"
                  ]
                }
              ]
            },
            "description": "One per document; timestamps ordered."
          }
        },
        "required": [
          "name",
          "email",
          "password",
          "legalConsents"
        ]
      }
    }
  }
}
```

**responses**

```json
{
  "201": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "user": {
              "type": "object",
              "properties": {
                "id": {
                  "type": "string",
                  "format": "uuid"
                },
                "startupId": {
                  "type": "string",
                  "format": "uuid"
                },
                "name": {
                  "type": "string"
                },
                "email": {
                  "type": "string",
                  "format": "email"
                },
                "role": {
                  "type": "string"
                }
              }
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## POST /api/auth/forgot-password

Request password recovery

Public recovery operation; no subscription required.

**security**

```json
[]
```

**parameters**

```json
[
  {
    "name": "Origin",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string"
    },
    "description": "Browser supplies an allowed origin. For Scalar mutations add the exact backend origin to CORS_ORIGINS."
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**requestBody**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "properties": {
          "email": {
            "type": "string",
            "format": "email",
            "maxLength": 254
          }
        },
        "required": [
          "email"
        ],
        "additionalProperties": false
      }
    }
  }
}
```

**responses**

```json
{
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "503": {
    "description": "Recovery unavailable",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "202": {
    "description": "Generic accepted response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "success": {
              "type": "boolean"
            },
            "message": {
              "type": "string"
            }
          }
        }
      }
    }
  }
}
```


## POST /api/auth/verify-otp

Verify recovery OTP

Public recovery operation; no subscription required.

**security**

```json
[]
```

**parameters**

```json
[
  {
    "name": "Origin",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string"
    },
    "description": "Browser supplies an allowed origin. For Scalar mutations add the exact backend origin to CORS_ORIGINS."
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**requestBody**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "properties": {
          "email": {
            "type": "string",
            "format": "email",
            "maxLength": 254
          },
          "otp": {
            "type": "string",
            "pattern": "^[0-9]{6}$"
          }
        },
        "required": [
          "email",
          "otp"
        ],
        "additionalProperties": false
      }
    }
  }
}
```

**responses**

```json
{
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "503": {
    "description": "Recovery unavailable",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "success": {
              "type": "boolean"
            }
          }
        }
      }
    }
  }
}
```


## POST /api/auth/reset-password

Reset password and revoke sessions

Public recovery operation; no subscription required. Reset requires the scoped HttpOnly recovery cookie.

**security**

```json
[]
```

**parameters**

```json
[
  {
    "name": "Origin",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string"
    },
    "description": "Browser supplies an allowed origin. For Scalar mutations add the exact backend origin to CORS_ORIGINS."
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**requestBody**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "properties": {
          "email": {
            "type": "string",
            "format": "email",
            "maxLength": 254
          },
          "newPassword": {
            "type": "string",
            "format": "password",
            "minLength": 8
          },
          "confirmPassword": {
            "type": "string",
            "format": "password",
            "minLength": 8
          }
        },
        "required": [
          "email",
          "newPassword",
          "confirmPassword"
        ],
        "additionalProperties": false
      }
    }
  }
}
```

**responses**

```json
{
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "503": {
    "description": "Recovery unavailable",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "success": {
              "type": "boolean"
            }
          }
        }
      }
    }
  }
}
```


## POST /api/auth/login

Login



**security**

```json
[]
```

**parameters**

```json
[
  {
    "name": "Origin",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string"
    },
    "description": "Browser supplies an allowed origin. For Scalar mutations add the exact backend origin to CORS_ORIGINS."
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**requestBody**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "properties": {
          "email": {
            "type": "string",
            "format": "email"
          },
          "password": {
            "type": "string",
            "format": "password"
          }
        },
        "required": [
          "email",
          "password"
        ]
      }
    }
  }
}
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "user": {
              "type": "object",
              "properties": {
                "id": {
                  "type": "string",
                  "format": "uuid"
                },
                "startupId": {
                  "type": "string",
                  "format": "uuid"
                },
                "name": {
                  "type": "string"
                },
                "email": {
                  "type": "string",
                  "format": "email"
                },
                "role": {
                  "type": "string"
                }
              }
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## GET /api/auth/me

Current Founder



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "view",
    "in": "query",
    "schema": {
      "type": "string",
      "enum": [
        "founder"
      ]
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "user": {
              "type": "object",
              "properties": {
                "id": {
                  "type": "string",
                  "format": "uuid"
                },
                "startupId": {
                  "type": "string",
                  "format": "uuid"
                },
                "name": {
                  "type": "string"
                },
                "email": {
                  "type": "string",
                  "format": "email"
                },
                "role": {
                  "type": "string"
                }
              }
            },
            "navigation": {
              "type": "object",
              "additionalProperties": true
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## POST /api/auth/refresh

Rotate refresh session



**security**

```json
[
  {
    "refreshCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "Origin",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string"
    },
    "description": "Browser supplies an allowed origin. For Scalar mutations add the exact backend origin to CORS_ORIGINS."
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "success": {
              "type": "boolean"
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## POST /api/auth/logout

Revoke session and clear cookies



**security**

```json
[]
```

**parameters**

```json
[
  {
    "name": "Origin",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string"
    },
    "description": "Browser supplies an allowed origin. For Scalar mutations add the exact backend origin to CORS_ORIGINS."
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "loggedOut": {
              "type": "boolean"
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## GET /api/startup

Read startup



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "account": {
              "type": "object",
              "additionalProperties": true
            },
            "startup": {
              "type": "object",
              "additionalProperties": true
            },
            "setupComplete": {
              "type": "boolean"
            },
            "bookingUrl": {
              "type": "string"
            },
            "documents": {
              "type": "array",
              "items": {
                "type": "object",
                "additionalProperties": true
              }
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## PATCH /api/startup

Update startup

Workspace derived from authenticated session. Setup completion requires Founder name, company, product and problem solved.

**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "Origin",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string"
    },
    "description": "Browser supplies an allowed origin. For Scalar mutations add the exact backend origin to CORS_ORIGINS."
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**requestBody**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "properties": {
          "account": {
            "type": "object",
            "properties": {
              "name": {
                "type": "string"
              },
              "designation": {
                "type": "string"
              },
              "mobileNumber": {
                "type": "string"
              },
              "contactEmail": {
                "type": "string"
              }
            }
          },
          "startup": {
            "type": "object",
            "properties": {
              "companyName": {
                "type": "string"
              },
              "product": {
                "type": "string"
              },
              "problemSolved": {
                "type": "string"
              },
              "industry": {
                "type": "string"
              },
              "customIndustry": {
                "type": "string"
              },
              "companySize": {
                "type": "string"
              },
              "country": {
                "type": "string"
              },
              "businessAddress": {
                "type": "string"
              },
              "website": {
                "type": "string"
              },
              "bookingUrl": {
                "type": "string"
              },
              "setupComplete": {
                "type": "boolean"
              }
            }
          }
        },
        "required": [
          "startup"
        ]
      }
    }
  }
}
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "additionalProperties": true
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## GET /api/settings

Read settings



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "account": {
              "type": "object",
              "additionalProperties": true
            },
            "startup": {
              "type": "object",
              "additionalProperties": true
            },
            "setupComplete": {
              "type": "boolean"
            },
            "bookingUrl": {
              "type": "string"
            },
            "subscription": {
              "type": "object",
              "nullable": true,
              "additionalProperties": true
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## PATCH /api/settings

Update settings

Workspace derived from authenticated session. Setup completion requires Founder name, company, product and problem solved.

**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "Origin",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string"
    },
    "description": "Browser supplies an allowed origin. For Scalar mutations add the exact backend origin to CORS_ORIGINS."
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**requestBody**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "properties": {
          "account": {
            "type": "object",
            "properties": {
              "name": {
                "type": "string"
              },
              "designation": {
                "type": "string"
              },
              "mobileNumber": {
                "type": "string"
              },
              "contactEmail": {
                "type": "string"
              }
            }
          },
          "startup": {
            "type": "object",
            "properties": {
              "companyName": {
                "type": "string"
              },
              "product": {
                "type": "string"
              },
              "problemSolved": {
                "type": "string"
              },
              "industry": {
                "type": "string"
              },
              "customIndustry": {
                "type": "string"
              },
              "companySize": {
                "type": "string"
              },
              "country": {
                "type": "string"
              },
              "businessAddress": {
                "type": "string"
              },
              "website": {
                "type": "string"
              },
              "bookingUrl": {
                "type": "string"
              },
              "setupComplete": {
                "type": "boolean"
              },
              "customers": {
                "type": "string"
              },
              "geography": {
                "type": "string"
              },
              "portfolioUrl": {
                "type": "string"
              },
              "portfolioLinkName": {
                "type": "string"
              },
              "senderEmail": {
                "type": "string"
              },
              "sendingDomain": {
                "type": "string"
              }
            }
          },
          "notificationPreferences": {
            "type": "object",
            "properties": {
              "campaignCompletion": {
                "type": "boolean"
              },
              "subscriptionReminders": {
                "type": "boolean"
              }
            }
          },
          "documentChanges": {
            "type": "array",
            "items": {
              "type": "object",
              "additionalProperties": true
            },
            "maxItems": 20
          }
        }
      }
    }
  }
}
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "additionalProperties": true
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## GET /api/icp

Read current ICP



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "view",
    "in": "query",
    "schema": {
      "type": "string",
      "enum": [
        "founder"
      ]
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "icp": {
              "type": "object",
              "nullable": true,
              "additionalProperties": true
            },
            "startup": {
              "type": "object",
              "additionalProperties": true
            },
            "documents": {
              "type": "array",
              "items": {
                "type": "object",
                "additionalProperties": true
              }
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## PUT /api/icp

Save current ICP



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "Origin",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string"
    },
    "description": "Browser supplies an allowed origin. For Scalar mutations add the exact backend origin to CORS_ORIGINS."
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**requestBody**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "properties": {
          "name": {
            "type": "string",
            "minLength": 1,
            "maxLength": 100
          },
          "geography": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "company_size": {
            "type": "string",
            "minLength": 1,
            "maxLength": 100
          },
          "pain_points": {
            "type": "string",
            "minLength": 1,
            "maxLength": 2000
          },
          "industries": {
            "type": "array",
            "minItems": 1,
            "maxItems": 30,
            "items": {
              "type": "string",
              "minLength": 1,
              "maxLength": 100
            }
          },
          "roles": {
            "type": "array",
            "minItems": 1,
            "maxItems": 30,
            "items": {
              "type": "string",
              "minLength": 1,
              "maxLength": 100
            }
          },
          "target_company_types": {
            "type": "string",
            "maxLength": 2000
          },
          "exclusions": {
            "type": "string",
            "maxLength": 2000
          },
          "objective": {
            "type": "string",
            "default": "Book qualified discovery conversations"
          }
        },
        "required": [
          "name",
          "geography",
          "company_size",
          "pain_points",
          "industries",
          "roles"
        ]
      }
    }
  }
}
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "icp": {
              "type": "object",
              "additionalProperties": true
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## POST /api/icp/approve

Approve reviewed ICP



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "Origin",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string"
    },
    "description": "Browser supplies an allowed origin. For Scalar mutations add the exact backend origin to CORS_ORIGINS."
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**requestBody**

```json
{
  "required": false,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "properties": {
          "updated_at": {
            "type": "string",
            "format": "date-time"
          }
        }
      }
    }
  }
}
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "icp": {
              "type": "object",
              "additionalProperties": true
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## POST /api/onboarding/complete

Complete onboarding



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "Origin",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string"
    },
    "description": "Browser supplies an allowed origin. For Scalar mutations add the exact backend origin to CORS_ORIGINS."
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "completedAt": {
              "type": "string",
              "format": "date-time"
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## POST /api/onboarding/dismiss-trial

Dismiss trial offer



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "Origin",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string"
    },
    "description": "Browser supplies an allowed origin. For Scalar mutations add the exact backend origin to CORS_ORIGINS."
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "success": {
              "type": "boolean"
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## GET /api/subscriptions/current

Current subscription



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "subscription": {
              "type": "object",
              "nullable": true,
              "additionalProperties": true
            },
            "active": {
              "type": "boolean"
            },
            "trialEligible": {
              "type": "boolean"
            },
            "trialOfferDismissed": {
              "type": "boolean"
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## POST /api/subscriptions/claim-trial

Explicitly claim trial



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "Origin",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string"
    },
    "description": "Browser supplies an allowed origin. For Scalar mutations add the exact backend origin to CORS_ORIGINS."
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "subscription": {
              "type": "object",
              "additionalProperties": true
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## GET /api/subscriptions/plans

Public plan catalog



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "plans": {
              "type": "array",
              "items": {
                "type": "object"
              }
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## GET /api/subscriptions/history

Subscription history



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "page",
    "in": "query",
    "schema": {
      "type": "integer",
      "minimum": 1,
      "default": 1
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "items": {
              "type": "array",
              "items": {
                "type": "object"
              }
            },
            "page": {
              "type": "integer"
            },
            "hasMore": {
              "type": "boolean"
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## POST /api/subscriptions/cancel

Cancel active trial



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "Origin",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string"
    },
    "description": "Browser supplies an allowed origin. For Scalar mutations add the exact backend origin to CORS_ORIGINS."
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "subscription": {
              "type": "object",
              "additionalProperties": true
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## POST /api/billing/checkout

Disabled payment checkout



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "Origin",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string"
    },
    "description": "Browser supplies an allowed origin. For Scalar mutations add the exact backend origin to CORS_ORIGINS."
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**responses**

```json
{
  "503": {
    "description": "PAYMENT_DISABLED"
  }
}
```


## GET /api/subscriptions/usage

Current period allowance usage



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "required": [
            "active",
            "categories"
          ],
          "properties": {
            "active": {
              "type": "boolean"
            },
            "periodStart": {
              "type": "string",
              "format": "date-time"
            },
            "periodEnd": {
              "type": "string",
              "format": "date-time"
            },
            "categories": {
              "type": "array",
              "items": {
                "type": "object",
                "properties": {
                  "category": {
                    "type": "string"
                  },
                  "limit": {
                    "type": "integer",
                    "minimum": 0
                  },
                  "consumed": {
                    "type": "integer",
                    "minimum": 0
                  },
                  "reserved": {
                    "type": "integer",
                    "minimum": 0
                  },
                  "remaining": {
                    "type": "integer",
                    "minimum": 0
                  }
                }
              }
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## GET /api/icp/profiles

List workspace ICP profiles



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "view",
    "in": "query",
    "schema": {
      "type": "string",
      "enum": [
        "founder"
      ]
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "items": {
              "type": "array",
              "items": {
                "type": "object"
              }
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## POST /api/icp/profiles

Create ICP profile



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "Origin",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string"
    },
    "description": "Browser supplies an allowed origin. For Scalar mutations add the exact backend origin to CORS_ORIGINS."
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**requestBody**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "properties": {
          "name": {
            "type": "string",
            "minLength": 1,
            "maxLength": 100
          },
          "geography": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "company_size": {
            "type": "string",
            "minLength": 1,
            "maxLength": 100
          },
          "pain_points": {
            "type": "string",
            "minLength": 1,
            "maxLength": 2000
          },
          "industries": {
            "type": "array",
            "minItems": 1,
            "maxItems": 30,
            "items": {
              "type": "string",
              "minLength": 1,
              "maxLength": 100
            }
          },
          "roles": {
            "type": "array",
            "minItems": 1,
            "maxItems": 30,
            "items": {
              "type": "string",
              "minLength": 1,
              "maxLength": 100
            }
          },
          "target_company_types": {
            "type": "string",
            "maxLength": 2000
          },
          "exclusions": {
            "type": "string",
            "maxLength": 2000
          },
          "objective": {
            "type": "string",
            "default": "Book qualified discovery conversations"
          }
        },
        "required": [
          "name",
          "geography",
          "company_size",
          "pain_points",
          "industries",
          "roles"
        ]
      }
    }
  }
}
```

**responses**

```json
{
  "201": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "icp": {
              "type": "object",
              "additionalProperties": true
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## PUT /api/icp/profiles/{id}

Edit selected ICP profile



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "Origin",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string"
    },
    "description": "Browser supplies an allowed origin. For Scalar mutations add the exact backend origin to CORS_ORIGINS."
  },
  {
    "name": "id",
    "in": "path",
    "required": true,
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**requestBody**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "required": [
          "criteria",
          "updated_at"
        ],
        "properties": {
          "criteria": {
            "type": "object",
            "properties": {
              "name": {
                "type": "string",
                "minLength": 1,
                "maxLength": 100
              },
              "geography": {
                "type": "string",
                "minLength": 1,
                "maxLength": 200
              },
              "company_size": {
                "type": "string",
                "minLength": 1,
                "maxLength": 100
              },
              "pain_points": {
                "type": "string",
                "minLength": 1,
                "maxLength": 2000
              },
              "industries": {
                "type": "array",
                "minItems": 1,
                "maxItems": 30,
                "items": {
                  "type": "string",
                  "minLength": 1,
                  "maxLength": 100
                }
              },
              "roles": {
                "type": "array",
                "minItems": 1,
                "maxItems": 30,
                "items": {
                  "type": "string",
                  "minLength": 1,
                  "maxLength": 100
                }
              },
              "target_company_types": {
                "type": "string",
                "maxLength": 2000
              },
              "exclusions": {
                "type": "string",
                "maxLength": 2000
              },
              "objective": {
                "type": "string",
                "default": "Book qualified discovery conversations"
              }
            },
            "required": [
              "name",
              "geography",
              "company_size",
              "pain_points",
              "industries",
              "roles"
            ]
          },
          "updated_at": {
            "type": "string",
            "format": "date-time"
          }
        }
      }
    }
  }
}
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "icp": {
              "type": "object",
              "additionalProperties": true
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## POST /api/icp/profiles/{id}/approve

Approve selected ICP revision



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "Origin",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string"
    },
    "description": "Browser supplies an allowed origin. For Scalar mutations add the exact backend origin to CORS_ORIGINS."
  },
  {
    "name": "id",
    "in": "path",
    "required": true,
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**requestBody**

```json
{
  "required": false,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "required": [
          "updated_at"
        ],
        "properties": {
          "updated_at": {
            "type": "string",
            "format": "date-time"
          }
        }
      }
    }
  }
}
```

**responses**

```json
{
  "200": {
    "description": "Successful response",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "icp": {
              "type": "object",
              "additionalProperties": true
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid input",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Authentication required or invalid credentials",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Origin, CSRF or workspace denied",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "409": {
    "description": "State conflict",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Rate limited",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "500": {
    "description": "Internal error",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## POST /api/prospects/discover

Queue approved ICP search



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "in": "header",
    "name": "X-CSRF-Token",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**requestBody**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "additionalProperties": false,
        "properties": {
          "icpId": {
            "type": "string",
            "format": "uuid"
          },
          "batchSize": {
            "type": "integer",
            "enum": [
              25,
              50,
              100
            ]
          },
          "idempotencyKey": {
            "type": "string",
            "format": "uuid"
          }
        },
        "required": [
          "icpId",
          "batchSize",
          "idempotencyKey"
        ]
      }
    }
  }
}
```

**responses**

```json
{
  "202": {
    "description": "Queue approved ICP search",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/DiscoveryJob"
        }
      }
    }
  },
  "400": {
    "description": "Request refused or unavailable"
  },
  "401": {
    "description": "Request refused or unavailable"
  },
  "403": {
    "description": "Request refused or unavailable"
  },
  "404": {
    "description": "Request refused or unavailable"
  },
  "409": {
    "description": "Request refused or unavailable"
  },
  "423": {
    "description": "Request refused or unavailable"
  },
  "429": {
    "description": "Request refused or unavailable"
  },
  "503": {
    "description": "Request refused or unavailable"
  }
}
```


## GET /api/prospects/discovery-jobs/{id}

Read stored progress



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "in": "path",
    "name": "id",
    "required": true,
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Read stored progress",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/DiscoveryJob"
        }
      }
    }
  },
  "400": {
    "description": "Request refused or unavailable"
  },
  "401": {
    "description": "Request refused or unavailable"
  },
  "403": {
    "description": "Request refused or unavailable"
  },
  "404": {
    "description": "Request refused or unavailable"
  },
  "409": {
    "description": "Request refused or unavailable"
  },
  "423": {
    "description": "Request refused or unavailable"
  },
  "429": {
    "description": "Request refused or unavailable"
  },
  "503": {
    "description": "Request refused or unavailable"
  }
}
```


## POST /api/prospects/discovery-jobs/{id}/cancel

Cancel undispatched work



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "in": "path",
    "name": "id",
    "required": true,
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  },
  {
    "in": "header",
    "name": "X-CSRF-Token",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Cancel undispatched work",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/DiscoveryJob"
        }
      }
    }
  },
  "400": {
    "description": "Request refused or unavailable"
  },
  "401": {
    "description": "Request refused or unavailable"
  },
  "403": {
    "description": "Request refused or unavailable"
  },
  "404": {
    "description": "Request refused or unavailable"
  },
  "409": {
    "description": "Request refused or unavailable"
  },
  "423": {
    "description": "Request refused or unavailable"
  },
  "429": {
    "description": "Request refused or unavailable"
  },
  "503": {
    "description": "Request refused or unavailable"
  }
}
```


## GET /api/prospects

List persisted companies



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "page",
    "in": "query",
    "schema": {
      "type": "integer"
    }
  },
  {
    "name": "limit",
    "in": "query",
    "schema": {
      "type": "integer",
      "minimum": 1,
      "maximum": 100
    }
  },
  {
    "name": "icpId",
    "in": "query",
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  },
  {
    "name": "q",
    "in": "query",
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "priority",
    "in": "query",
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "status",
    "in": "query",
    "schema": {
      "type": "string"
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "List persisted companies",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/DiscoveryPage"
        }
      }
    }
  },
  "400": {
    "description": "Request refused or unavailable"
  },
  "401": {
    "description": "Request refused or unavailable"
  },
  "403": {
    "description": "Request refused or unavailable"
  },
  "404": {
    "description": "Request refused or unavailable"
  },
  "409": {
    "description": "Request refused or unavailable"
  },
  "423": {
    "description": "Request refused or unavailable"
  },
  "429": {
    "description": "Request refused or unavailable"
  },
  "503": {
    "description": "Request refused or unavailable"
  }
}
```


## GET /api/prospects/{id}

Company by prospect ID



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "in": "path",
    "name": "id",
    "required": true,
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  },
  {
    "name": "page",
    "in": "query",
    "schema": {
      "type": "integer"
    }
  },
  {
    "name": "limit",
    "in": "query",
    "schema": {
      "type": "integer",
      "minimum": 1,
      "maximum": 100
    }
  },
  {
    "name": "icpId",
    "in": "query",
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  },
  {
    "name": "q",
    "in": "query",
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "priority",
    "in": "query",
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "status",
    "in": "query",
    "schema": {
      "type": "string"
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Company by prospect ID",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/DiscoveryPage"
        }
      }
    }
  },
  "400": {
    "description": "Request refused or unavailable"
  },
  "401": {
    "description": "Request refused or unavailable"
  },
  "403": {
    "description": "Request refused or unavailable"
  },
  "404": {
    "description": "Request refused or unavailable"
  },
  "409": {
    "description": "Request refused or unavailable"
  },
  "423": {
    "description": "Request refused or unavailable"
  },
  "429": {
    "description": "Request refused or unavailable"
  },
  "503": {
    "description": "Request refused or unavailable"
  }
}
```


## GET /api/prospects/{id}/intelligence

History by prospect ID



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "in": "path",
    "name": "id",
    "required": true,
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  },
  {
    "name": "page",
    "in": "query",
    "schema": {
      "type": "integer"
    }
  },
  {
    "name": "limit",
    "in": "query",
    "schema": {
      "type": "integer",
      "minimum": 1,
      "maximum": 100
    }
  },
  {
    "name": "icpId",
    "in": "query",
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  },
  {
    "name": "q",
    "in": "query",
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "priority",
    "in": "query",
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "status",
    "in": "query",
    "schema": {
      "type": "string"
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "History by prospect ID",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/DiscoveryPage"
        }
      }
    }
  },
  "400": {
    "description": "Request refused or unavailable"
  },
  "401": {
    "description": "Request refused or unavailable"
  },
  "403": {
    "description": "Request refused or unavailable"
  },
  "404": {
    "description": "Request refused or unavailable"
  },
  "409": {
    "description": "Request refused or unavailable"
  },
  "423": {
    "description": "Request refused or unavailable"
  },
  "429": {
    "description": "Request refused or unavailable"
  },
  "503": {
    "description": "Request refused or unavailable"
  }
}
```


## POST /api/prospects/{id}/decision-makers

Request one evaluation-bound Hunter Domain Search



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "in": "path",
    "name": "id",
    "required": true,
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  },
  {
    "in": "header",
    "name": "X-CSRF-Token",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**requestBody**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "evaluationId"
        ],
        "properties": {
          "evaluationId": {
            "type": "string",
            "format": "uuid"
          }
        }
      }
    }
  }
}
```

**responses**

```json
{
  "200": {
    "description": "Lookup status. Uncertain results require reconciliation and must not be redispatched.",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "required": [
            "status"
          ],
          "properties": {
            "status": {
              "type": "string"
            },
            "count": {
              "type": "integer",
              "minimum": 0,
              "maximum": 3
            },
            "issue": {
              "type": "string",
              "nullable": true
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Invalid identifiers"
  },
  "401": {
    "description": "Authentication required"
  },
  "403": {
    "description": "Founder owner and CSRF required"
  },
  "423": {
    "description": "Missing grant or verified pricing"
  },
  "503": {
    "description": "Lookup unconfirmed"
  }
}
```


## GET /api/prospects/{id}/decision-makers

Eligible company contacts



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "in": "path",
    "name": "id",
    "required": true,
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  },
  {
    "name": "page",
    "in": "query",
    "schema": {
      "type": "integer"
    }
  },
  {
    "name": "limit",
    "in": "query",
    "schema": {
      "type": "integer",
      "minimum": 1,
      "maximum": 100
    }
  },
  {
    "name": "icpId",
    "in": "query",
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  },
  {
    "name": "q",
    "in": "query",
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "priority",
    "in": "query",
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "status",
    "in": "query",
    "schema": {
      "type": "string"
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Eligible company contacts",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/DiscoveryPage"
        }
      }
    }
  },
  "400": {
    "description": "Request refused or unavailable"
  },
  "401": {
    "description": "Request refused or unavailable"
  },
  "403": {
    "description": "Request refused or unavailable"
  },
  "404": {
    "description": "Request refused or unavailable"
  },
  "409": {
    "description": "Request refused or unavailable"
  },
  "423": {
    "description": "Request refused or unavailable"
  },
  "429": {
    "description": "Request refused or unavailable"
  },
  "503": {
    "description": "Request refused or unavailable"
  }
}
```


## GET /api/leads

Qualified evaluations



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "page",
    "in": "query",
    "schema": {
      "type": "integer"
    }
  },
  {
    "name": "limit",
    "in": "query",
    "schema": {
      "type": "integer",
      "minimum": 1,
      "maximum": 100
    }
  },
  {
    "name": "icpId",
    "in": "query",
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  },
  {
    "name": "q",
    "in": "query",
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "priority",
    "in": "query",
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "status",
    "in": "query",
    "schema": {
      "type": "string"
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Qualified evaluations",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/DiscoveryPage"
        }
      }
    }
  },
  "400": {
    "description": "Request refused or unavailable"
  },
  "401": {
    "description": "Request refused or unavailable"
  },
  "403": {
    "description": "Request refused or unavailable"
  },
  "404": {
    "description": "Request refused or unavailable"
  },
  "409": {
    "description": "Request refused or unavailable"
  },
  "423": {
    "description": "Request refused or unavailable"
  },
  "429": {
    "description": "Request refused or unavailable"
  },
  "503": {
    "description": "Request refused or unavailable"
  }
}
```


## GET /api/leads/{id}

Lead by evaluation ID



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "in": "path",
    "name": "id",
    "required": true,
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  },
  {
    "name": "page",
    "in": "query",
    "schema": {
      "type": "integer"
    }
  },
  {
    "name": "limit",
    "in": "query",
    "schema": {
      "type": "integer",
      "minimum": 1,
      "maximum": 100
    }
  },
  {
    "name": "icpId",
    "in": "query",
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  },
  {
    "name": "q",
    "in": "query",
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "priority",
    "in": "query",
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "status",
    "in": "query",
    "schema": {
      "type": "string"
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Lead by evaluation ID",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/DiscoveryPage"
        }
      }
    }
  },
  "400": {
    "description": "Request refused or unavailable"
  },
  "401": {
    "description": "Request refused or unavailable"
  },
  "403": {
    "description": "Request refused or unavailable"
  },
  "404": {
    "description": "Request refused or unavailable"
  },
  "409": {
    "description": "Request refused or unavailable"
  },
  "423": {
    "description": "Request refused or unavailable"
  },
  "429": {
    "description": "Request refused or unavailable"
  },
  "503": {
    "description": "Request refused or unavailable"
  }
}
```


## GET /api/decision-makers

Companies with contacts



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "page",
    "in": "query",
    "schema": {
      "type": "integer"
    }
  },
  {
    "name": "limit",
    "in": "query",
    "schema": {
      "type": "integer",
      "minimum": 1,
      "maximum": 100
    }
  },
  {
    "name": "icpId",
    "in": "query",
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  },
  {
    "name": "q",
    "in": "query",
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "priority",
    "in": "query",
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "status",
    "in": "query",
    "schema": {
      "type": "string"
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Companies with contacts",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/DiscoveryPage"
        }
      }
    }
  },
  "400": {
    "description": "Request refused or unavailable"
  },
  "401": {
    "description": "Request refused or unavailable"
  },
  "403": {
    "description": "Request refused or unavailable"
  },
  "404": {
    "description": "Request refused or unavailable"
  },
  "409": {
    "description": "Request refused or unavailable"
  },
  "423": {
    "description": "Request refused or unavailable"
  },
  "429": {
    "description": "Request refused or unavailable"
  },
  "503": {
    "description": "Request refused or unavailable"
  }
}
```


## PATCH /api/decision-makers/{id}

Choose primary contact



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "in": "path",
    "name": "id",
    "required": true,
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  },
  {
    "in": "header",
    "name": "X-CSRF-Token",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**requestBody**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "additionalProperties": false,
        "properties": {
          "primary": {
            "type": "boolean",
            "enum": [
              true
            ]
          },
          "evaluationId": {
            "type": "string",
            "format": "uuid"
          }
        },
        "required": [
          "primary",
          "evaluationId"
        ]
      }
    }
  }
}
```

**responses**

```json
{
  "200": {
    "description": "Choose primary contact",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "primary": {
              "type": "boolean"
            }
          }
        }
      }
    }
  },
  "400": {
    "description": "Request refused or unavailable"
  },
  "401": {
    "description": "Request refused or unavailable"
  },
  "403": {
    "description": "Request refused or unavailable"
  },
  "404": {
    "description": "Request refused or unavailable"
  },
  "409": {
    "description": "Request refused or unavailable"
  },
  "423": {
    "description": "Request refused or unavailable"
  },
  "429": {
    "description": "Request refused or unavailable"
  },
  "503": {
    "description": "Request refused or unavailable"
  }
}
```


## GET /api/mail/auth/status

Read Gmail mailbox status



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**responses**

```json
{
  "400": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "503": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "200": {
    "description": "Success",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "mode": {
              "type": "string"
            },
            "configured": {
              "type": "boolean"
            },
            "connected": {
              "type": "boolean"
            },
            "email": {
              "type": "string",
              "nullable": true
            },
            "updatedAt": {
              "type": "string",
              "nullable": true
            }
          }
        }
      }
    }
  }
}
```


## POST /api/mail/auth/connect

Start Gmail OAuth



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**responses**

```json
{
  "400": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "503": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "200": {
    "description": "Success",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "url": {
              "type": "string"
            },
            "state": {
              "type": "string"
            }
          }
        }
      }
    }
  }
}
```


## GET /api/mail/auth/callback

Complete Gmail OAuth



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "state",
    "in": "query",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "code",
    "in": "query",
    "required": false,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "error",
    "in": "query",
    "required": false,
    "schema": {
      "type": "string"
    }
  }
]
```

**responses**

```json
{
  "400": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "503": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "200": {
    "description": "Success",
    "content": {
      "application/json": {
        "schema": {
          "type": "object",
          "properties": {
            "connected": {
              "type": "boolean"
            },
            "email": {
              "type": "string"
            }
          }
        }
      }
    }
  },
  "303": {
    "description": "Redirect to Settings"
  },
  "502": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  }
}
```


## POST /api/mail/auth/disconnect

Disconnect Gmail and request Google revocation once



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**responses**

```json
{
  "400": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "401": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "403": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "429": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "503": {
    "description": "Request rejected",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "#/components/schemas/Error"
        }
      }
    }
  },
  "202": {
    "description": "Disconnected locally. Remote revocation remains uncertain and reconnect is blocked."
  },
  "204": {
    "description": "Pending authorization cancelled or Google acknowledged revocation. Revoked accounts require review before reconnect."
  }
}
```


## GET /api/prospects/{id}/company-evidence

Read staged Founder evidence and version (development only)



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "id",
    "in": "path",
    "required": true,
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  }
]
```

**responses**

```json
{
  "200": {
    "description": "Successful Founder request"
  },
  "default": {
    "description": "Request rejected or unconfirmed"
  }
}
```


## PUT /api/prospects/{id}/company-evidence

Stage at least one Founder fact with a public HTTPS citation (development only)



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "id",
    "in": "path",
    "required": true,
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**requestBody**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "properties": {
          "version": {
            "type": "string",
            "minLength": 1,
            "maxLength": 80
          },
          "input": {
            "type": "object",
            "properties": {
              "sourceUrl": {
                "type": "string",
                "format": "uri",
                "pattern": "^https://",
                "maxLength": 2048
              },
              "industry": {
                "type": "string",
                "maxLength": 200,
                "nullable": true
              },
              "location": {
                "type": "string",
                "maxLength": 200,
                "nullable": true
              },
              "company_size": {
                "type": "string",
                "maxLength": 200,
                "nullable": true
              },
              "company_type": {
                "type": "string",
                "maxLength": 200,
                "nullable": true
              },
              "description": {
                "type": "string",
                "maxLength": 1200,
                "nullable": true
              }
            },
            "required": [
              "sourceUrl"
            ],
            "additionalProperties": false
          }
        },
        "required": [
          "version",
          "input"
        ],
        "additionalProperties": false
      }
    }
  }
}
```

**responses**

```json
{
  "200": {
    "description": "Successful Founder request"
  },
  "default": {
    "description": "Request rejected or unconfirmed"
  }
}
```


## POST /api/prospects/{id}/re-evaluate

Request eligible insufficient-data recovery on the approved revision (development only)



**security**

```json
[
  {
    "accessCookie": []
  }
]
```

**parameters**

```json
[
  {
    "name": "id",
    "in": "path",
    "required": true,
    "schema": {
      "type": "string",
      "format": "uuid"
    }
  },
  {
    "name": "X-CSRF-Token",
    "in": "header",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "bluecode-browser"
      ]
    }
  }
]
```

**requestBody**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "properties": {
          "icpId": {
            "type": "string",
            "format": "uuid"
          },
          "previousId": {
            "type": "string",
            "format": "uuid"
          },
          "suppliedAt": {
            "type": "string",
            "format": "date-time"
          },
          "revision": {
            "type": "string",
            "format": "date-time"
          }
        },
        "required": [
          "icpId",
          "previousId",
          "suppliedAt",
          "revision"
        ],
        "additionalProperties": false
      }
    }
  }
}
```

**responses**

```json
{
  "200": {
    "description": "Successful Founder request"
  },
  "default": {
    "description": "Request rejected or unconfirmed"
  }
}
```
