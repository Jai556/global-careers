import crypto from 'crypto';

export interface SecurityCodePatternConfig {
  containerSelector: string;
  inputPattern: string;
  inputCount: number;
  method: 'synthetic';
}

export interface AtsConfirmationConfig {
  formGoneSelectors: string[];
  urlPatterns: string[];
  selectors: string[];
  textPatterns: string[];
}

export interface AtsBlockerConfig {
  captchaSelectors: string[];
  errorSelectors: string[];
  blockerTextPatterns: string[];
}

export interface AtsEngineSchema {
  frameUrlPatterns: string[];
  formSelectors: string[];
  fieldSelectors: {
    firstName: string[];
    lastName: string[];
    fullName: string[];
    email: string[];
    phone: string[];
    location: string[];
    resumeFile: string[];
    linkedin: string[];
    github: string[];
  };
  submitSelectors: string[];
  securityCode: SecurityCodePatternConfig | null;
  confirmation: AtsConfirmationConfig;
  blockers: AtsBlockerConfig;
}

export interface RemoteAtsConfigRegistry {
  version: string;
  updatedAt: string;
  minRunnerVersion: string;
  engines: {
    greenhouse: AtsEngineSchema;
    lever: AtsEngineSchema;
    ashby: AtsEngineSchema;
    workday: AtsEngineSchema;
    stripe: AtsEngineSchema;
  };
}

export const ATS_CONFIG_REGISTRY: RemoteAtsConfigRegistry = {
  version: '2026.12.02',
  updatedAt: '2026-12-02T00:00:00.000Z',
  minRunnerVersion: '1.0.0',
  engines: {
    greenhouse: {
      frameUrlPatterns: [
        'job-boards\\.greenhouse\\.io\\/embed\\/job_app',
        'boards\\.greenhouse\\.io',
        'job-boards\\.greenhouse\\.io'
      ],
      formSelectors: ['form#application_form', 'form[action*="greenhouse"]'],
      fieldSelectors: {
        firstName: ['#first_name', 'input[name*="first_name"]'],
        lastName: ['#last_name', 'input[name*="last_name"]'],
        fullName: ['#name', 'input[name*="name"]'],
        email: ['#email', 'input[type="email"]', 'input[name*="email"]'],
        phone: ['#phone', 'input[type="tel"]', 'input[name*="phone"]'],
        location: ['#candidate-location', 'input[id*="location"]'],
        resumeFile: ['#resume', 'input[type="file"][name*="resume"]', 'input[type="file"]'],
        linkedin: ['input[name*="linkedin"]', 'input[id*="linkedin"]'],
        github: ['input[name*="github"]', 'input[id*="github"]']
      },
      submitSelectors: ['button[type="submit"]', 'input[type="submit"]', '#submit_app', '.postings-btn'],
      securityCode: {
        containerSelector: 'fieldset.security-code',
        inputPattern: '#security-input-{i}',
        inputCount: 8,
        method: 'synthetic'
      },
      confirmation: {
        formGoneSelectors: ['form#application_form'],
        urlPatterns: ['confirmation', 'thank', 'complete'],
        selectors: ['.application-confirmation', '[data-testid="application-confirmation"]'],
        textPatterns: [
          'application has been submitted',
          'thank you for applying',
          'application submitted',
          'we have received your application'
        ]
      },
      blockers: {
        captchaSelectors: [
          '.cf-turnstile',
          'iframe[src*="challenges.cloudflare.com"]',
          'iframe[src*="hcaptcha.com"]',
          '.h-captcha',
          '.g-recaptcha',
          'iframe[src*="recaptcha"]'
        ],
        errorSelectors: [
          '.helper-text--error',
          '.error-message',
          '[aria-invalid="true"]',
          '.field-error'
        ],
        blockerTextPatterns: [
          'verify you are human',
          'complete the security check',
          'please fill out all required fields',
          'this field is required'
        ]
      }
    },
    lever: {
      frameUrlPatterns: ['jobs\\.lever\\.co'],
      formSelectors: ['form.application-form', 'form[action*="lever"]'],
      fieldSelectors: {
        firstName: ['input[name="name"]'],
        lastName: [],
        fullName: ['input[name="name"]', '.application-name input'],
        email: ['input[name="email"]', 'input[type="email"]'],
        phone: ['input[name="phone"]', 'input[type="tel"]'],
        location: ['input[name="location"]', 'input[id*="location"]'],
        resumeFile: ['input[name="resume"]', 'input[type="file"]'],
        linkedin: ['input[name="urls[LinkedIn]"]', 'input[name*="linkedin"]'],
        github: ['input[name="urls[GitHub]"]', 'input[name*="github"]']
      },
      submitSelectors: ['button.postings-btn', 'button[type="submit"]', 'input[type="submit"]'],
      securityCode: null,
      confirmation: {
        formGoneSelectors: ['form.application-form'],
        urlPatterns: ['thanks', 'confirmation', 'thank-you', 'complete'],
        selectors: ['.application-confirmation', '[data-qa="msg-submit-success"]'],
        textPatterns: [
          'your application has been submitted',
          'thanks for applying',
          'thank you for applying',
          'application submitted'
        ]
      },
      blockers: {
        captchaSelectors: [
          '.h-captcha',
          'iframe[src*="hcaptcha.com"]',
          '.g-recaptcha',
          'iframe[src*="recaptcha"]',
          '.cf-turnstile'
        ],
        errorSelectors: [
          '.application-error',
          '.error-message',
          '[aria-invalid="true"]',
          '.invalid-feedback'
        ],
        blockerTextPatterns: ['verify you are human', 'please fill in required', 'this field is required']
      }
    },
    ashby: {
      frameUrlPatterns: ['jobs\\.ashbyhq\\.com', 'app\\.ashbyhq\\.com'],
      formSelectors: ['form[data-testid="application-form"]', 'form[action*="ashby"]'],
      fieldSelectors: {
        firstName: ['input[name="_systemfield_first_name"]', 'input[id*="first"]'],
        lastName: ['input[name="_systemfield_last_name"]', 'input[id*="last"]'],
        fullName: ['input[name="_systemfield_name"]', 'input[name="name"]'],
        email: ['input[name="_systemfield_email"]', 'input[type="email"]'],
        phone: ['input[name="_systemfield_phone"]', 'input[type="tel"]'],
        location: ['input[name*="location"]', 'input[id*="location"]'],
        resumeFile: ['input[name="_systemfield_resume"]', 'input[type="file"]'],
        linkedin: ['input[name*="linkedin"]'],
        github: ['input[name*="github"]']
      },
      submitSelectors: ['button[type="submit"]', 'input[type="submit"]', '[data-testid="submit-application"]'],
      securityCode: null,
      confirmation: {
        formGoneSelectors: ['form[data-testid="application-form"]'],
        urlPatterns: ['confirmation', 'thank', 'success', 'complete'],
        selectors: ['[data-testid="application-submitted"]', '[data-testid="confirmation-banner"]'],
        textPatterns: [
          'your application has been submitted',
          'application received',
          'thank you for applying',
          'application submitted'
        ]
      },
      blockers: {
        captchaSelectors: [
          '.cf-turnstile',
          'iframe[src*="challenges.cloudflare.com"]',
          '.h-captcha',
          'iframe[src*="hcaptcha.com"]',
          '.g-recaptcha'
        ],
        errorSelectors: ['[data-testid="error-message"]', '.error-message', '[aria-invalid="true"]'],
        blockerTextPatterns: ['verify you are human', 'required field', 'please answer all required questions']
      }
    },
    workday: {
      frameUrlPatterns: ['myworkdayjobs\\.com', 'wd\\d+\\.myworkdayjobs\\.com'],
      formSelectors: ['form[data-automation-id*="apply"]', '[data-automation-id="applyFlowPage"]'],
      fieldSelectors: {
        firstName: ['input[data-automation-id="legalNameSection_firstName"]'],
        lastName: ['input[data-automation-id="legalNameSection_lastName"]'],
        fullName: ['input[data-automation-id*="name"]'],
        email: ['input[data-automation-id="email"]', 'input[type="email"]'],
        phone: ['input[data-automation-id="phone-number"]', 'input[type="tel"]'],
        location: ['input[data-automation-id="addressSection_city"]'],
        resumeFile: ['input[data-automation-id="file-upload-input-ref"]', 'input[type="file"]'],
        linkedin: ['input[data-automation-id*="linkedin"]'],
        github: ['input[data-automation-id*="github"]']
      },
      submitSelectors: [
        'button[data-automation-id="bottom-navigation-next-button"]',
        'button[data-automation-id="pageFooterNextButton"]',
        'button[type="submit"]'
      ],
      securityCode: null,
      confirmation: {
        formGoneSelectors: ['[data-automation-id="applyFlowPage"]'],
        urlPatterns: ['confirmation', 'thank', 'submitted'],
        selectors: [
          '[data-automation-id="applicationSubmitted"]',
          '[data-automation-id="thankYouMessage"]'
        ],
        textPatterns: [
          'thank you for applying',
          'application has been submitted',
          'we have received your application',
          'your application was submitted'
        ]
      },
      blockers: {
        captchaSelectors: ['.cf-turnstile', 'iframe[src*="recaptcha"]', '.g-recaptcha'],
        errorSelectors: [
          '[data-automation-id="errorBanner"]',
          '[data-automation-id="inlineError"]',
          '[aria-invalid="true"]'
        ],
        blockerTextPatterns: ['error', 'this field is required', 'you must sign in']
      }
    },
    stripe: {
      frameUrlPatterns: ['stripe\\.com\\/jobs', 'job-boards\\.greenhouse\\.io\\/stripe', 'boards\\.greenhouse\\.io\\/stripe'],
      formSelectors: ['form#application_form', 'form[action*="greenhouse"]'],
      fieldSelectors: {
        firstName: ['#first_name', 'input[name*="first_name"]'],
        lastName: ['#last_name', 'input[name*="last_name"]'],
        fullName: ['#name'],
        email: ['#email', 'input[type="email"]'],
        phone: ['#phone', 'input[type="tel"]'],
        location: ['#candidate-location', 'input[id*="location"]'],
        resumeFile: ['#resume', 'input[type="file"]'],
        linkedin: ['input[name*="linkedin"]', 'input[id*="linkedin"]'],
        github: ['input[name*="github"]', 'input[id*="github"]']
      },
      submitSelectors: ['button[type="submit"]', 'input[type="submit"]', '.postings-btn'],
      securityCode: {
        containerSelector: 'fieldset.security-code',
        inputPattern: '#security-input-{i}',
        inputCount: 8,
        method: 'synthetic'
      },
      confirmation: {
        formGoneSelectors: ['form#application_form'],
        urlPatterns: ['confirmation', 'thank', 'complete'],
        selectors: ['.application-confirmation', '[data-testid="application-confirmation"]'],
        textPatterns: [
          'thank you for applying',
          'application has been submitted',
          'application submitted'
        ]
      },
      blockers: {
        captchaSelectors: [
          '.cf-turnstile',
          'iframe[src*="challenges.cloudflare.com"]',
          '.g-recaptcha',
          'iframe[src*="recaptcha"]',
          '.h-captcha'
        ],
        errorSelectors: ['.helper-text--error', '.error-message', '[aria-invalid="true"]'],
        blockerTextPatterns: ['verify you are human', 'this field is required', 'security code']
      }
    }
  }
};

export function computeAtsConfigEtag(config: RemoteAtsConfigRegistry): string {
  const hash = crypto
    .createHash('sha256')
    .update(JSON.stringify(config))
    .digest('hex')
    .slice(0, 16);
  return `"ats-${config.version}-${hash}"`;
}

/**
 * Compares semver strings (e.g., "0.9.0" < "1.0.0").
 */
export function isRunnerVersionBelowMin(
  runnerVersion: string | null | undefined,
  minVersion: string
): boolean {
  if (!runnerVersion || typeof runnerVersion !== 'string') return false;
  const clean = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('.')
      .map(n => parseInt(n.replace(/\D.*$/, ''), 10) || 0);

  const cur = clean(runnerVersion);
  const min = clean(minVersion);
  const len = Math.max(cur.length, min.length, 3);
  for (let i = 0; i < len; i++) {
    const a = cur[i] ?? 0;
    const b = min[i] ?? 0;
    if (a < b) return true;
    if (a > b) return false;
  }
  return false;
}
