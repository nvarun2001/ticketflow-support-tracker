import {
  fetchBackendUserProfile,
  getDashboardUrlForRole,
  isFirebaseConfigured,
  loginWithEmail,
  mapAuthError,
  redirectIfAuthenticated,
  registerCustomerWithEmail,
  sendPasswordReset
} from './auth.js';
import { openModal, refreshIcons, setButtonLoading, showToast } from './components.js';
import { escapeHtml, getQueryParam, isValidEmail } from './utils.js';

const tabSignIn = document.getElementById('tab-signin');
const tabRegister = document.getElementById('tab-register');
const authHeading = document.getElementById('auth-heading');
const authSubheading = document.getElementById('auth-subheading');
const authAlert = document.getElementById('auth-alert');

// Login elements
const loginForm = document.getElementById('login-form');
const emailInput = document.getElementById('login-email');
const passwordInput = document.getElementById('login-password');
const rememberMeCheckbox = document.getElementById('remember-me');
const togglePasswordBtn = document.getElementById('toggle-password-btn');
const forgotPasswordBtn = document.getElementById('forgot-password-btn');
const loginSubmitBtn = document.getElementById('login-submit-btn');
const emailError = document.getElementById('email-error');
const passwordError = document.getElementById('password-error');

// Register elements
const registerForm = document.getElementById('register-form');
const regNameInput = document.getElementById('reg-name');
const regEmailInput = document.getElementById('reg-email');
const regPasswordInput = document.getElementById('reg-password');
const regConfirmInput = document.getElementById('reg-confirm-password');
const toggleRegPasswordBtn = document.getElementById('toggle-reg-password-btn');
const registerSubmitBtn = document.getElementById('register-submit-btn');
const regNameError = document.getElementById('reg-name-error');
const regEmailError = document.getElementById('reg-email-error');
const regPasswordError = document.getElementById('reg-password-error');
const regConfirmError = document.getElementById('reg-confirm-error');
const regStrengthWrap = document.getElementById('reg-strength-wrap');
const regStrengthFill = document.getElementById('reg-strength-fill');
const regStrengthLabel = document.getElementById('reg-strength-label');

let isSubmitting = false;

function showBanner(message, type = 'error') {
  authAlert.className = `alert alert-${type}`;
  authAlert.innerHTML = `<i data-lucide="${type === 'info' ? 'info' : 'alert-circle'}" width="17" height="17" style="flex-shrink:0; margin-top:2px;"></i><span>${escapeHtml(message)}</span>`;
  authAlert.classList.remove('hidden');
  refreshIcons();
}

function clearBanner() {
  authAlert.classList.add('hidden');
  authAlert.innerHTML = '';
}

function clearLoginErrors() {
  emailError.textContent = '';
  passwordError.textContent = '';
  emailInput.classList.remove('is-invalid');
  passwordInput.classList.remove('is-invalid');
}

function clearRegisterErrors() {
  regNameError.textContent = '';
  regEmailError.textContent = '';
  regPasswordError.textContent = '';
  regConfirmError.textContent = '';
  regNameInput.classList.remove('is-invalid');
  regEmailInput.classList.remove('is-invalid');
  regPasswordInput.classList.remove('is-invalid');
  regConfirmInput.classList.remove('is-invalid');
}

function switchAuthMode(mode) {
  clearBanner();
  clearLoginErrors();
  clearRegisterErrors();

  const isRegister = mode === 'register';
  tabSignIn.classList.toggle('active', !isRegister);
  tabRegister.classList.toggle('active', isRegister);
  tabSignIn.setAttribute('aria-selected', String(!isRegister));
  tabRegister.setAttribute('aria-selected', String(isRegister));

  loginForm.classList.toggle('hidden', isRegister);
  registerForm.classList.toggle('hidden', !isRegister);

  if (isRegister) {
    authHeading.textContent = 'Create your account';
    authSubheading.textContent = 'Register for the TicketFlow customer portal in seconds.';
  } else {
    authHeading.textContent = 'Welcome back';
    authSubheading.textContent = 'Sign in with your TicketFlow email and password to continue.';
  }
  refreshIcons();
}

function bindPasswordToggle(button, input) {
  button?.addEventListener('click', () => {
    const isHidden = input.type === 'password';
    input.type = isHidden ? 'text' : 'password';
    button.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
    button.innerHTML = `<i data-lucide="${isHidden ? 'eye-off' : 'eye'}" width="16" height="16"></i>`;
    refreshIcons();
  });
}

function updatePasswordStrength(password) {
  if (!password) {
    regStrengthWrap.classList.add('hidden');
    return;
  }
  regStrengthWrap.classList.remove('hidden');

  let score = 0;
  if (password.length >= 6) score += 1;
  if (password.length >= 10) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/[0-9]/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1;

  if (score <= 1) {
    regStrengthFill.style.width = '30%';
    regStrengthFill.style.backgroundColor = 'var(--error)';
    regStrengthLabel.textContent = 'Weak — use 8+ characters with letters and numbers';
  } else if (score === 2 || score === 3) {
    regStrengthFill.style.width = '68%';
    regStrengthFill.style.backgroundColor = 'var(--warning)';
    regStrengthLabel.textContent = 'Fair — add uppercase or symbols to strengthen';
  } else {
    regStrengthFill.style.width = '100%';
    regStrengthFill.style.backgroundColor = 'var(--success)';
    regStrengthLabel.textContent = 'Strong password';
  }
}

async function init() {
  refreshIcons();

  if (getQueryParam('reason') === 'session-expired') {
    showBanner('Your session expired. Please sign in again.', 'info');
  }

  if (getQueryParam('mode') === 'register') {
    switchAuthMode('register');
  }

  if (!isFirebaseConfigured()) {
    showBanner(
      'Firebase web configuration is not set yet. Update public/js/firebase-config.js before signing in.',
      'info'
    );
    return;
  }

  await redirectIfAuthenticated();
}

tabSignIn?.addEventListener('click', () => switchAuthMode('signin'));
tabRegister?.addEventListener('click', () => switchAuthMode('register'));

bindPasswordToggle(togglePasswordBtn, passwordInput);
bindPasswordToggle(toggleRegPasswordBtn, regPasswordInput);

regPasswordInput?.addEventListener('input', (e) => updatePasswordStrength(e.target.value));

loginForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (isSubmitting) return;

  clearBanner();
  clearLoginErrors();

  const email = emailInput.value.trim();
  const password = passwordInput.value;

  let hasError = false;
  if (!email) {
    emailError.textContent = 'Email address is required.';
    emailInput.classList.add('is-invalid');
    hasError = true;
  } else if (!isValidEmail(email)) {
    emailError.textContent = 'Please enter a valid email address.';
    emailInput.classList.add('is-invalid');
    hasError = true;
  }

  if (!password) {
    passwordError.textContent = 'Password is required.';
    passwordInput.classList.add('is-invalid');
    hasError = true;
  }

  if (hasError) return;

  if (!isFirebaseConfigured()) {
    showBanner('Firebase web configuration is missing in public/js/firebase-config.js.');
    return;
  }

  isSubmitting = true;
  setButtonLoading(loginSubmitBtn, true, 'Signing in...');

  try {
    const firebaseUser = await loginWithEmail(email, password, rememberMeCheckbox.checked);
    const token = await firebaseUser.getIdToken(true);
    const profile = await fetchBackendUserProfile(token);
    window.location.replace(getDashboardUrlForRole(profile.role));
  } catch (err) {
    showBanner(mapAuthError(err), 'error');
    setButtonLoading(loginSubmitBtn, false);
    isSubmitting = false;
  }
});

registerForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (isSubmitting) return;

  clearBanner();
  clearRegisterErrors();

  const name = regNameInput.value.trim();
  const email = regEmailInput.value.trim();
  const password = regPasswordInput.value;
  const confirmPassword = regConfirmInput.value;

  let hasError = false;
  if (name.length < 2 || name.length > 80) {
    regNameError.textContent = 'Full name must be between 2 and 80 characters.';
    regNameInput.classList.add('is-invalid');
    hasError = true;
  }

  if (!email) {
    regEmailError.textContent = 'Email address is required.';
    regEmailInput.classList.add('is-invalid');
    hasError = true;
  } else if (!isValidEmail(email)) {
    regEmailError.textContent = 'Please enter a valid email address.';
    regEmailInput.classList.add('is-invalid');
    hasError = true;
  }

  if (password.length < 6) {
    regPasswordError.textContent = 'Password must be at least 6 characters.';
    regPasswordInput.classList.add('is-invalid');
    hasError = true;
  }

  if (confirmPassword !== password) {
    regConfirmError.textContent = 'Passwords do not match.';
    regConfirmInput.classList.add('is-invalid');
    hasError = true;
  }

  if (hasError) return;

  if (!isFirebaseConfigured()) {
    showBanner('Firebase web configuration is missing in public/js/firebase-config.js.');
    return;
  }

  isSubmitting = true;
  setButtonLoading(registerSubmitBtn, true, 'Creating account...');

  try {
    const profile = await registerCustomerWithEmail(name, email, password, true);
    window.location.replace(getDashboardUrlForRole(profile.role));
  } catch (err) {
    showBanner(mapAuthError(err), 'error');
    setButtonLoading(registerSubmitBtn, false);
    isSubmitting = false;
  }
});

forgotPasswordBtn?.addEventListener('click', () => {
  const prefill = isValidEmail(emailInput.value.trim()) ? emailInput.value.trim() : '';
  openModal({
    title: 'Reset your password',
    size: 'sm',
    bodyHtml: `
      <form id="reset-password-form" class="auth-form" novalidate>
        <p class="text-small text-muted">
          Enter the email address associated with your TicketFlow account and we will send you a password reset link.
        </p>
        <div class="form-group">
          <label for="reset-email" class="form-label">Email Address</label>
          <input type="email" id="reset-email" class="form-control" placeholder="name@company.com" value="${escapeHtml(prefill)}" required />
          <span class="form-error" id="reset-email-error"></span>
        </div>
        <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:4px;">
          <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
          <button type="submit" id="reset-submit-btn" class="btn btn-primary">Send Reset Link</button>
        </div>
      </form>
    `,
    onMount: (modal, close) => {
      const resetForm = modal.querySelector('#reset-password-form');
      const resetEmailInput = modal.querySelector('#reset-email');
      const resetErr = modal.querySelector('#reset-email-error');
      const resetSubmitBtn = modal.querySelector('#reset-submit-btn');

      resetForm.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        resetErr.textContent = '';
        const targetEmail = resetEmailInput.value.trim();

        if (!isValidEmail(targetEmail)) {
          resetErr.textContent = 'Please enter a valid email address.';
          return;
        }

        if (!isFirebaseConfigured()) {
          resetErr.textContent = 'Firebase configuration is missing.';
          return;
        }

        setButtonLoading(resetSubmitBtn, true, 'Sending...');
        try {
          await sendPasswordReset(targetEmail);
          close();
          showToast('If an account exists for that email, a reset link has been sent.', 'success', 'Reset Email Sent');
        } catch (err) {
          resetErr.textContent = mapAuthError(err);
          setButtonLoading(resetSubmitBtn, false);
        }
      });
    }
  });
});

init();
