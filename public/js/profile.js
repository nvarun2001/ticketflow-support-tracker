import { api } from './api.js';
import { logoutUser, mapAuthError, requireAuth, updateUserPassword } from './auth.js';
import {
  refreshIcons,
  renderAppShell,
  setButtonLoading,
  showConfirmDialog,
  showToast
} from './components.js';
import { formatDate, getInitials } from './utils.js';

let currentProfile = null;

function populateProfileView(profile) {
  const roleLabel = profile.role === 'agent' ? 'Support Agent' : 'Customer';
  document.getElementById('profile-avatar').textContent = getInitials(profile.name);
  document.getElementById('profile-display-name').textContent = profile.name;
  document.getElementById('profile-role-badge').textContent = roleLabel;
  document.getElementById('profile-email-display').textContent = profile.email;
  document.getElementById('profile-created-display').textContent = `Member since ${formatDate(profile.createdAt)}`;

  document.getElementById('input-display-name').value = profile.name;
  document.getElementById('input-email-readonly').value = profile.email;
  document.getElementById('input-role-readonly').value = roleLabel;
}

async function init() {
  const session = await requireAuth(['agent', 'customer']);
  if (!session) return;
  currentProfile = session.profile;

  renderAppShell({
    user: currentProfile,
    activeNav: 'profile',
    pageTitle: 'Profile'
  });

  populateProfileView(currentProfile);

  // Update display name
  const nameForm = document.getElementById('profile-name-form');
  nameForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('err-display-name');
    const nameInput = document.getElementById('input-display-name');
    const btn = document.getElementById('save-name-btn');
    errEl.textContent = '';

    const name = nameInput.value.trim();
    if (name.length < 2 || name.length > 80) {
      errEl.textContent = 'Display name must be between 2 and 80 characters.';
      return;
    }

    setButtonLoading(btn, true, 'Saving...');
    try {
      const res = await api.patch('/me', { name });
      currentProfile = res.data;
      populateProfileView(currentProfile);

      // Update shell display name & avatar
      const sidebarNameEl = document.getElementById('shell-sidebar-name');
      if (sidebarNameEl) sidebarNameEl.textContent = currentProfile.name;

      showToast('Display name updated successfully.', 'success');
    } catch (err) {
      errEl.textContent = err.message;
    } finally {
      setButtonLoading(btn, false);
    }
  });

  // Update password with reauthentication
  const pwdForm = document.getElementById('profile-password-form');
  pwdForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const curErr = document.getElementById('err-current-password');
    const newErr = document.getElementById('err-new-password');
    const confErr = document.getElementById('err-confirm-password');
    const genErr = document.getElementById('err-password-general');
    const btn = document.getElementById('update-password-btn');

    curErr.textContent = '';
    newErr.textContent = '';
    confErr.textContent = '';
    genErr.textContent = '';

    const currentPassword = document.getElementById('current-password').value;
    const newPassword = document.getElementById('new-password').value;
    const confirmPassword = document.getElementById('confirm-password').value;

    let invalid = false;
    if (!currentPassword) {
      curErr.textContent = 'Current password is required.';
      invalid = true;
    }
    if (newPassword.length < 6) {
      newErr.textContent = 'New password must be at least 6 characters.';
      invalid = true;
    }
    if (newPassword !== confirmPassword) {
      confErr.textContent = 'Passwords do not match.';
      invalid = true;
    }
    if (invalid) return;

    setButtonLoading(btn, true, 'Updating...');
    try {
      await updateUserPassword(currentPassword, newPassword);
      pwdForm.reset();
      showToast('Your password has been updated.', 'success');
    } catch (err) {
      genErr.textContent = mapAuthError(err);
    } finally {
      setButtonLoading(btn, false);
    }
  });

  document.getElementById('profile-logout-btn').addEventListener('click', async () => {
    const confirmed = await showConfirmDialog({
      title: 'Sign out of TicketFlow?',
      message: 'You will be redirected to the sign-in screen.',
      confirmLabel: 'Sign Out',
      cancelLabel: 'Cancel'
    });
    if (confirmed) {
      await logoutUser(true);
    }
  });

  refreshIcons();
}

init();
