let config;
let accessToken = null;
let sessionId = null;
let authCode = null;
let userAccessToken = null;

fetch('./keys.json')
  .then(response => response.json())
  .then(data => {
    config = data;
    log('Конфигурация загружена');

    // Обработка redirect результата
    const params = new URLSearchParams(window.location.search);

    const redirectAuthCode = params.get('auth_code');
    const redirectSessionId = params.get('session_id');
    const redirectStatus = params.get('status');

    if (redirectAuthCode) {
      authCode = redirectAuthCode;
      sessionId = redirectSessionId;

      log('=== Redirect Result ===');
      log(`Status: ${redirectStatus}`);
      log(`Session ID: ${sessionId}`);
      log(`Auth Code: ${authCode}`);
    }
  });

function log(message) {
  const logElement = document.getElementById('log');
  logElement.textContent += `${new Date().toLocaleTimeString()} - ${message}\n`;
  logElement.scrollTop = logElement.scrollHeight;
}

function extractMyIDResult(eventData) {
  if (eventData?.data?.data) {
    return eventData.data.data;
  }

  if (eventData?.data) {
    return eventData.data;
  }

  return {};
}

async function getToken() {
  try {
    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: config.client_id,
      client_secret: config.client_secret
    });

    const response = await fetch(
      `${config.host}/api/v1/oauth2/access-token`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body
      }
    );

    const data = await response.json();

    accessToken = data.access_token;

    log('Access token получен');

    console.log(data);

  } catch (e) {
    log(`Ошибка получения токена: ${e.message}`);
  }
}

async function createSession() {
  if (!accessToken) {
    alert('Сначала получите Access Token');
    return;
  }

  try {
    const response = await fetch(
      `${config.host}/api/v1/web/sessions`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          max_retries: 3,
          external_id: crypto.randomUUID(),
          ip_address: '195.158.8.218'
        })
      }
    );

    const data = await response.json();

    sessionId = data.session_id;

    log(`Session создана: ${sessionId}`);

    console.log(data);

  } catch (e) {
    log(`Ошибка создания сессии: ${e.message}`);
  }
}

function screenChangeListener() {
  const iframe = document.getElementById("myid_iframe");

  if (!iframe || !iframe.contentWindow) {
    return;
  }

  iframe.contentWindow.postMessage(
    {
      cmd: "screen",
      screen: {
        width: window.screen.width,
        height: window.screen.height
      },
      height: window.innerHeight,
      width: window.innerWidth
    },
    "*"
  );
}

function openMyID() {
  if (!sessionId) {
    alert('Сначала создайте сессию');
    return;
  }

  const flow = document.getElementById('flow').value;
  const mode = document.getElementById('mode').value;

  let url =
    `${config.web_host}/?session_id=${sessionId}` +
    `&redirect_uri=${encodeURIComponent(config.redirect_uri)}` +
    `&lang=ru`;

  if (flow === 'iframe') {
    url += '&iframe=true';
  }

  if (mode === 'passport') {
    const passport = document.getElementById('passport').value;
    const birthDate = document.getElementById('birthDate').value;

    url += `&pass_data=${passport}`;
    url += `&birth_date=${birthDate}`;
  }

  log('Открываем MyID');
  console.log(url);

  if (flow === 'redirect') {
    window.location.href = url;
  } else {
    document.getElementById('iframeContainer').innerHTML = `
      <iframe
        id="myid_iframe"
        src="${url}"
        allow="camera; fullscreen"
        style="width:100%;height:90vh;border:none;"
      ></iframe>
    `;

    const iframe = document.getElementById("myid_iframe");

    iframe.addEventListener(
      "load",
      screenChangeListener
    );

    window.addEventListener(
      "resize",
      screenChangeListener
    );
  }
}

async function getSessionResult() {
  if (!sessionId) {
    alert('Нет session_id');
    return;
  }

  try {
    const response = await fetch(
      `${config.host}/api/v1/web/sessions/${sessionId}/result`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      }
    );

    const data = await response.json();

    console.log(data);

    if (data.auth_code) {
      authCode = data.auth_code;
      log(`Auth code получен через result endpoint`);
      log(`Auth code: ${authCode}`);
    }

    log(JSON.stringify(data, null, 2));

  } catch (e) {
    log(`Ошибка получения результата: ${e.message}`);
  }
}

async function getUserData() {
  if (!authCode) {
    alert('Сначала получите auth_code');
    return;
  }

  try {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: config.client_id,
      client_secret: config.client_secret,
      code: authCode,
      method: 'strong',
      scope: 'address,contacts,doc_data,common_data'
    });

    const tokenResponse = await fetch(
      `${config.host}/api/v1/oauth2/access-token`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body
      }
    );

    const tokenData = await tokenResponse.json();

    console.log(tokenData);

    userAccessToken = tokenData.access_token;

    log('Пользовательский access_token получен');

    const userResponse = await fetch(
      `${config.host}/api/v1/users/me`,
      {
        headers: {
          Authorization: `Bearer ${userAccessToken}`
        }
      }
    );

    const userData = await userResponse.json();

    console.log(userData);

    log('=== USER DATA ===');
    log(JSON.stringify(userData, null, 2));

  } catch (e) {
    log(`Ошибка получения данных пользователя: ${e.message}`);
  }
}
const myidEvents = [];

function saveEvent(event) {
  myidEvents.push({
    timestamp: new Date().toISOString(),
    event: event
  });

  console.log("Current events:", myidEvents);
}

window.addEventListener('message', (e) => {
   saveEvent(e.data);

  if (e.data.source !== 'MyIDWebSDK') {
    return;
  }

  console.log('MyID Event:', e.data);

  const result = extractMyIDResult(e.data);

  switch (e.data.status) {

    case -1:
      log(`EXCEPTION: ${e.data.error}`);
      break;

    case 0:
      if (typeof e.data.data === 'string') {
        log(`IN_PROGRESS: ${e.data.data}`);
      } else {
        log('IN_PROGRESS');
      }
      break;

    case 1:
      authCode = result.auth_code;

      log('LIVENESS_PASSED');
      log(`Auth Code: ${result.auth_code}`);
      log(`Comparison: ${result.comparison_value}`);
      log(`Result Code: ${result.result_code}`);
      log(`Result Note: ${result.result_note}`);

      console.log('Success Result:', result);

      break;

    case 2:
      log('LIVENESS_FAILED');
      log(`Result Code: ${result.result_code}`);
      log(`Result Note: ${result.result_note}`);

      console.log('Failed Result:', result);

      break;

    case 3:
      log('RETRY');
      break;

    case 4:
      log('EXITED');

      const iframeContainer =
        document.getElementById('iframeContainer');

      if (iframeContainer) {
        iframeContainer.innerHTML = '';
      }

      break;

    case 100:
      log('LOADING');
      break;

    case 101:
      log('LOADED');
      break;

    default:
      log(`UNKNOWN STATUS: ${JSON.stringify(e.data)}`);
  }
});