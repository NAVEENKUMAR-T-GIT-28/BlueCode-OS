import {HttpError} from '../core/errors/HttpError.js';

const errors = {
  AI_DISABLED:[503,'AI generation is disabled.'],
  AI_MOCK_FORBIDDEN:[503,'Mock generation is unavailable in this environment.'],
  AI_CONFIGURATION_ERROR:[503,'AI configuration is invalid.'],
  AI_WORKFLOW_NOT_FOUND:[404,'Unknown AI workflow.'],
  AI_INVALID_INPUT:[400,'Invalid generation request.'],
  AI_DRAFT_CHANGED:[409,'The draft changed. Reload the saved version.'],
  AI_DRAFT_SAVE_UNCERTAIN:[503,'Draft persistence could not be verified. Reload the draft before retrying.'],
  AI_ACCESS_DENIED:[403,'AI generation is not authorized.'],
  AI_PROVIDER_UNAVAILABLE:[503,'AI provider is unavailable.'],
  AI_MODEL_NOT_FOUND:[503,'The configured model is unavailable.'],
  AI_TIMEOUT:[504,'AI generation timed out.'],
  AI_CANCELLED:[409,'Generation was cancelled.'],
  AI_INVALID_RESPONSE:[502,'The model returned an unusable draft.'],
  AI_USAGE_LIMIT_EXCEEDED:[429,'The AI token allowance is exhausted.'],
  AI_USAGE_RECORD_FAILED:[503,'The AI run could not be recorded. Check its status before retrying.'],
  AI_DUPLICATE_RUN:[409,'This generation request was already reserved. Refresh the draft.'],
  AI_INTERNAL_ERROR:[500,'AI generation failed.']
};
export function aiError(code) {
  const [status,message]=errors[code];
  return new HttpError(status,message,undefined,code);
}
