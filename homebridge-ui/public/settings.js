/* global document, homebridge, Option */
const element = id => document.getElementById(id);
const email = element('email');
const code = element('code');
const account = element('account');
const statusMessage = element('status');

function showMessage(message, error = false) {
  statusMessage.className = error ? 'text-danger' : 'text-success';
  statusMessage.textContent = message;
}

function showCodeStep(active) {
  email.readOnly = active;
  code.value = '';
  code.disabled = !active;
  element('verification').hidden = !active;
  element('resend').hidden = !active;
  element('change').hidden = !active;
  element('submit').textContent = active ? 'Verify code' : 'Send code';
}

async function setup() {
  const schema = await homebridge.getPluginConfigSchema();
  const configs = await homebridge.getPluginConfig();
  const platform = element('platform');
  let selected = 0;
  let form;

  function newConfig() {
    return { platform: schema.pluginAlias, name: schema.schema.properties.name.default };
  }

  function updateSaveButton() {
    if (!account.disabled && configs.every(config => typeof config.token === 'string' && config.token.trim())) {
      homebridge.enableSaveButton();
    } else {
      homebridge.disableSaveButton();
    }
  }

  async function updateConfig() {
    try {
      await homebridge.updatePluginConfig(configs);
      updateSaveButton();
    } catch {
      homebridge.disableSaveButton();
      showMessage('Could not update the settings. Reopen the plugin configuration and try again.', true);
    }
  }

  // showSchemaForm only supports singular plugins. Keep each platform's settings separate.
  function renderSettings() {
    form?.end();
    const config = configs[selected];
    platform.replaceChildren(...configs.map((item, index) => new Option(`${index + 1}. ${item.name || 'Kobold'}`, index)));
    platform.selectedIndex = selected;
    element('remove').hidden = configs.length === 1;
    element('confirm-remove').hidden = true;
    element('sign-in').open = false;
    email.value = '';
    showCodeStep(false);
    showMessage('');

    form = homebridge.createForm(schema, config);
    form.onChange(async fields => {
      // The form omits empty fields and may omit settings managed elsewhere, e.g. _bridge.
      for (const key of Object.keys(schema.schema.properties)) {
        if (key !== '_bridge') {
          config[key] = key === 'token' ? fields.token?.trim() : fields[key];
        }
      }
      platform.options[selected].text = `${selected + 1}. ${config.name || 'Kobold'}`;
      await updateConfig();
    });
  }

  platform.onchange = () => {
    selected = platform.selectedIndex;
    renderSettings();
  };
  element('add').onclick = async () => {
    selected = configs.push(newConfig()) - 1;
    renderSettings();
    await updateConfig();
  };
  element('remove').onclick = () => {
    element('confirm-remove').hidden = false;
  };
  element('cancel').onclick = () => {
    element('confirm-remove').hidden = true;
  };
  element('confirm').onclick = async () => {
    // Homebridge merges by index. Clear keys absent from the platform moving into each slot.
    for (let i = selected; i < configs.length - 1; i++) {
      for (const key of Object.keys(configs[i])) {
        if (!Object.hasOwn(configs[i + 1], key)) {
          configs[i + 1][key] = undefined;
        }
      }
    }
    configs.splice(selected, 1);
    selected = 0;
    renderSettings();
    await updateConfig();
  };

  async function signIn(verify) {
    if (account.disabled) {
      return;
    }
    account.disabled = true;
    updateSaveButton();
    let tokenChanged = false;
    showMessage(verify ? 'Verifying code…' : 'Sending code…');
    try {
      const address = email.value.trim();
      if (verify) {
        const { token } = await homebridge.request('/verify-code', { email: address, code: code.value });
        if (typeof token !== 'string' || !token.trim()) {
          throw new Error('Vorwerk did not return an ID token. Please try again.');
        }
        configs[selected].token = token;
        tokenChanged = true;
        renderSettings();
        showMessage('Token filled in. Click Save and restart Homebridge to use it.');
      } else {
        await homebridge.request('/request-code', { email: address });
        showCodeStep(true);
        showMessage('Code requested. Check your inbox and spam folder.');
      }
    } catch (error) {
      showMessage(error?.message || 'Sign-in failed. Please try again.', true);
    } finally {
      code.value = '';
      account.disabled = false;
      if (!code.disabled) {
        code.focus();
      }
      if (tokenChanged) {
        await updateConfig();
      } else {
        updateSaveButton();
      }
    }
  }

  element('login').onsubmit = event => {
    event.preventDefault();
    return signIn(!code.disabled);
  };
  element('resend').onclick = () => signIn(false);
  element('change').onclick = () => {
    showCodeStep(false);
    showMessage('');
    email.focus();
  };

  if (!configs.length) {
    configs.push(newConfig());
  }
  renderSettings();
  account.disabled = false;
  await updateConfig();
}

homebridge.disableSaveButton();
setup().catch(() => showMessage('Could not load Kobold settings. Close the window and try again.', true));
