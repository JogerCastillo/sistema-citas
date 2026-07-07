(function () {
  'use strict';

  var cfg = typeof APP_CONFIG !== 'undefined' ? APP_CONFIG : {};
  var API_BASE_URL = cfg.API_BASE_URL || 'http://localhost:4000/api';
  var PREFIX = cfg.STORAGE_PREFIX || 'sistema_citas';
  var DEV_MODE = cfg.DEV_MODE === true;

  var STORAGE_KEY = PREFIX + '_registros';
  var AUTH_TOKEN_KEY = PREFIX + '_auth_token';
  var AUTH_USER_KEY = PREFIX + '_auth_user';

  var VALID_STATUSES = ['pendiente', 'confirmada', 'completada', 'cancelada'];

  var authPanel = document.getElementById('auth-panel');
  var lockedPanel = document.getElementById('locked-panel');
  var authForm = document.getElementById('auth-form');
  var authEmailInput = document.getElementById('auth-email');
  var authPasswordInput = document.getElementById('auth-password');
  var logoutButton = document.getElementById('logout-btn');
  var sessionChip = document.getElementById('session-chip');
  var sessionUser = document.getElementById('session-user');
  var systemNotice = document.getElementById('system-notice');

  var kpiGrid = document.querySelector('.kpi-grid');
  var formPanel = document.querySelector('.panel--form');
  var tablePanel = document.querySelector('.panel--table');

  var form = document.getElementById('appointment-form');
  var appointmentIdInput = document.getElementById('appointment-id');
  var clientNameInput = document.getElementById('client-name');
  var clientPhoneInput = document.getElementById('client-phone');
  var serviceInput = document.getElementById('service');
  var dateInput = document.getElementById('date');
  var timeInput = document.getElementById('time');
  var statusInput = document.getElementById('status');
  var notesInput = document.getElementById('notes');
  var submitButton = document.getElementById('submit-btn');
  var cancelEditButton = document.getElementById('cancel-edit-btn');
  var formModeLabel = document.getElementById('form-mode');

  var searchInput = document.getElementById('search');
  var filterStatusInput = document.getElementById('filter-status');
  var filterDateInput = document.getElementById('filter-date');

  var appointmentBody = document.getElementById('appointment-body');
  var emptyState = document.getElementById('empty-state');
  var rowTemplate = document.getElementById('row-template');

  var kpiToday = document.getElementById('kpi-today');
  var kpiPending = document.getElementById('kpi-pending');
  var kpiCompleted = document.getElementById('kpi-completed');
  var kpiClients = document.getElementById('kpi-clients');
  var dataSourceStatus = document.getElementById('data-source-status');

  function sanitizeInput(value) {
    if (typeof value !== 'string') return '';
    return value
      .replace(/[<>&"']/g, function (ch) {
        var map = { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#x27;' };
        return map[ch] || ch;
      })
      .trim();
  }

  function validateStatus(status) {
    return VALID_STATUSES.indexOf(status) !== -1 ? status : 'pendiente';
  }

  var appointments = [];
  var dataSource = 'local';
  var authToken = '';
  var currentUser = null;
  var noticeTimer = null;

  function loadLocalAppointments() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      return [];
    }
  }

  function saveLocalAppointments() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appointments));
  }

  function saveAuthSession(token, user) {
    authToken = token || '';
    currentUser = user || null;

    if (authToken && currentUser) {
      localStorage.setItem(AUTH_TOKEN_KEY, authToken);
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(currentUser));
      return;
    }

    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
  }

  function restoreAuthSession() {
    var token = localStorage.getItem(AUTH_TOKEN_KEY);
    var userRaw = localStorage.getItem(AUTH_USER_KEY);

    if (!token || !userRaw) {
      saveAuthSession('', null);
      return;
    }

    try {
      var user = JSON.parse(userRaw);
      saveAuthSession(token, user);
    } catch (error) {
      saveAuthSession('', null);
    }
  }

  function updateDataSourceLabel() {
    if (!dataSourceStatus) return;

    if (dataSource === 'api') {
      dataSourceStatus.textContent = 'Modo de datos: API conectada';
      return;
    }

    dataSourceStatus.textContent = 'Modo de datos: local (sin API)';
  }

  function showNotice(message, tone) {
    if (!systemNotice) return;

    if (noticeTimer) {
      clearTimeout(noticeTimer);
      noticeTimer = null;
    }

    if (!message) {
      systemNotice.hidden = true;
      systemNotice.textContent = '';
      systemNotice.className = 'notice-banner';
      return;
    }

    systemNotice.textContent = message;
    systemNotice.className = 'notice-banner notice-banner--' + (tone || 'info');
    systemNotice.hidden = false;

    noticeTimer = setTimeout(function () {
      systemNotice.hidden = true;
      systemNotice.textContent = '';
      systemNotice.className = 'notice-banner';
      noticeTimer = null;
    }, 4200);
  }

  function setMainVisibility(enabled) {
    kpiGrid.hidden = !enabled;
    formPanel.hidden = !enabled;
    tablePanel.hidden = !enabled;
  }

  function updateSessionUi() {
    var isApiMode = dataSource === 'api';
    var hasSession = !!authToken && !!currentUser;

    authPanel.hidden = !isApiMode || hasSession;
    lockedPanel.hidden = !isApiMode || hasSession;
    sessionChip.hidden = !isApiMode || !hasSession;

    if (hasSession) {
      sessionUser.textContent = currentUser.name + ' (' + currentUser.role + ')';
    } else {
      sessionUser.textContent = '';
    }

    if (!isApiMode) {
      setMainVisibility(true);
      return;
    }

    setMainVisibility(hasSession);
  }

  async function requestApi(path, options) {
    var requestOptions = options || {};
    var headers = requestOptions.headers || {};

    if (authToken) {
      headers.Authorization = 'Bearer ' + authToken;
    }

    requestOptions.headers = headers;

    var response = await fetch(API_BASE_URL + path, requestOptions);

    if (!response.ok) {
      var message = 'No se pudo completar la solicitud.';
      try {
        var payload = await response.json();
        message = payload.message || message;
      } catch (error) {
      }
      throw new Error(message);
    }

    if (response.status === 204) {
      return null;
    }

    return response.json();
  }

  async function detectApiAvailability() {
    try {
      var response = await fetch(API_BASE_URL + '/health');
      var health = response.ok ? await response.json() : null;

      if (health && health.auth) {
        dataSource = 'api';
        showNotice('API conectada y lista para trabajar con autenticacion.', 'success');
      } else {
        dataSource = 'local';
        showNotice('API detectada sin usuarios de desarrollo. Se activo el modo local.', 'warning');
      }
    } catch (error) {
      dataSource = 'local';
      showNotice('No se detecto la API. Se activo el modo local con almacenamiento persistente.', 'info');
    }

    updateDataSourceLabel();
  }

  async function validateApiSession() {
    if (dataSource !== 'api') {
      saveAuthSession('', null);
      return;
    }

    restoreAuthSession();
    if (!authToken) return;

    try {
      var response = await requestApi('/auth/me');
      saveAuthSession(authToken, response.user);
    } catch (error) {
      saveAuthSession('', null);
    }
  }

  function createAppointment(data) {
    return {
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
      clientName: sanitizeInput(data.clientName),
      clientPhone: sanitizeInput(data.clientPhone),
      service: sanitizeInput(data.service),
      date: data.date,
      time: data.time,
      status: validateStatus(data.status),
      notes: sanitizeInput(data.notes),
      createdAt: new Date().toISOString()
    };
  }

  function getFormData() {
    return {
      id: appointmentIdInput.value,
      clientName: clientNameInput.value,
      clientPhone: clientPhoneInput.value,
      service: serviceInput.value,
      date: dateInput.value,
      time: timeInput.value,
      status: statusInput.value,
      notes: notesInput.value
    };
  }

  function validateData(data) {
    if (!data.clientName || !data.clientPhone || !data.service || !data.date || !data.time || !data.status) {
      return 'Completa todos los campos obligatorios.';
    }

    var selected = new Date(data.date + 'T' + data.time + ':00');
    if (Number.isNaN(selected.getTime())) {
      return 'La fecha y la hora no son validas.';
    }

    return null;
  }

  function resetForm() {
    form.reset();
    appointmentIdInput.value = '';
    statusInput.value = 'pendiente';
    formModeLabel.textContent = 'Modo actual: nueva cita';
    submitButton.textContent = 'Guardar cita';
  }

  function setEditMode(appointment) {
    appointmentIdInput.value = appointment.id;
    clientNameInput.value = appointment.clientName;
    clientPhoneInput.value = appointment.clientPhone;
    serviceInput.value = appointment.service;
    dateInput.value = appointment.date;
    timeInput.value = appointment.time;
    statusInput.value = appointment.status;
    notesInput.value = appointment.notes || '';

    formModeLabel.textContent = 'Modo actual: edicion';
    submitButton.textContent = 'Actualizar cita';
    clientNameInput.focus();
  }

  async function handleAuthSubmit(event) {
    event.preventDefault();

    var email = authEmailInput.value.trim();
    var password = authPasswordInput.value;

    if (!email || !password) {
      alert('Ingresa correo y contrasena.');
      return;
    }

    try {
      var response = await requestApi('/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, password: password })
      });

      saveAuthSession(response.token, response.user);
      authForm.reset();
      updateSessionUi();
      showNotice('Sesion iniciada correctamente.', 'success');
      await refreshAppointments();
    } catch (error) {
      showNotice(error.message || 'No se pudo iniciar sesion.', 'error');
    }
  }

  function handleLogout() {
    saveAuthSession('', null);
    appointments = [];
    appointmentBody.innerHTML = '';
    renderKpi();
    updateSessionUi();
    showNotice('Sesion cerrada.', 'info');
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (dataSource === 'api' && !authToken) {
      alert('Inicia sesion para guardar cambios.');
      return;
    }

    var data = getFormData();
    var error = validateData(data);

    if (error) {
      alert(error);
      return;
    }

    try {
      if (dataSource === 'api') {
        var payload = {
          clientName: data.clientName.trim(),
          clientPhone: data.clientPhone.trim(),
          service: data.service.trim(),
          date: data.date,
          time: data.time,
          status: data.status,
          notes: data.notes.trim()
        };

        if (data.id) {
          await requestApi('/appointments/' + data.id, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
        } else {
          await requestApi('/appointments', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
        }
      } else if (data.id) {
        var index = appointments.findIndex(function (item) {
          return item.id === data.id;
        });

        if (index !== -1) {
          appointments[index] = {
            id: appointments[index].id,
            createdAt: appointments[index].createdAt,
            clientName: sanitizeInput(data.clientName),
            clientPhone: sanitizeInput(data.clientPhone),
            service: sanitizeInput(data.service),
            date: data.date,
            time: data.time,
            status: validateStatus(data.status),
            notes: sanitizeInput(data.notes)
          };
        }
      } else {
        appointments.push(createAppointment(data));
      }

      sortAppointments();

      if (dataSource === 'local') {
        saveLocalAppointments();
      }

      resetForm();
      showNotice(data.id ? 'Cita actualizada.' : 'Cita guardada.', 'success');
      await refreshAppointments();
    } catch (requestError) {
      showNotice(requestError.message || 'No se pudo guardar la cita.', 'error');
    }
  }

  function sortAppointments() {
    appointments.sort(function (a, b) {
      var aDate = new Date(a.date + 'T' + a.time + ':00').getTime();
      var bDate = new Date(b.date + 'T' + b.time + ':00').getTime();
      return aDate - bDate;
    });
  }

  function formatDate(date) {
    var parsed = new Date(date + 'T00:00:00');
    if (Number.isNaN(parsed.getTime())) return date;

    return parsed.toLocaleDateString('es-CO', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  }

  function applyFilters(list) {
    var query = searchInput.value.trim().toLowerCase();
    var status = filterStatusInput.value;
    var date = filterDateInput.value;

    return list.filter(function (appointment) {
      var textMatches = !query ||
        appointment.clientName.toLowerCase().includes(query) ||
        appointment.clientPhone.toLowerCase().includes(query) ||
        appointment.service.toLowerCase().includes(query);

      var statusMatches = status === 'todos' || appointment.status === status;
      var dateMatches = !date || appointment.date === date;

      return textMatches && statusMatches && dateMatches;
    });
  }

  function nextStatus(current) {
    var flow = ['pendiente', 'confirmada', 'completada', 'cancelada'];
    var index = flow.indexOf(current);
    return flow[(index + 1) % flow.length];
  }

  async function handleRowAction(event) {
    var actionButton = event.target.closest('button[data-action]');
    if (!actionButton) return;

    var row = actionButton.closest('tr');
    if (!row) return;

    var id = row.getAttribute('data-id');
    var action = actionButton.getAttribute('data-action');

    var index = appointments.findIndex(function (item) {
      return item.id === id;
    });

    if (index === -1) return;

    try {
      if (action === 'edit') {
        setEditMode(appointments[index]);
        return;
      }

      if (action === 'delete') {
        var confirmed = window.confirm('Esta accion eliminara la cita seleccionada.');
        if (!confirmed) return;

        if (dataSource === 'api') {
          await requestApi('/appointments/' + id, { method: 'DELETE' });
        } else {
          appointments.splice(index, 1);
          saveLocalAppointments();
        }

        await refreshAppointments();
        showNotice('Cita eliminada.', 'success');
        return;
      }

      if (action === 'toggle') {
        var status = nextStatus(appointments[index].status);

        if (dataSource === 'api') {
          await requestApi('/appointments/' + id + '/status', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: status })
          });
        } else {
          appointments[index].status = status;
          saveLocalAppointments();
        }

        await refreshAppointments();
        showNotice('Estado actualizado a ' + status + '.', 'info');
      }
    } catch (requestError) {
      showNotice(requestError.message || 'No se pudo completar la accion.', 'error');
    }
  }

  function renderTable() {
    var visibleAppointments = applyFilters(appointments);
    appointmentBody.innerHTML = '';

    if (visibleAppointments.length === 0) {
      emptyState.classList.add('is-visible');
      return;
    }

    emptyState.classList.remove('is-visible');

    visibleAppointments.forEach(function (appointment) {
      var node = rowTemplate.content.cloneNode(true);
      var row = node.querySelector('tr');
      row.setAttribute('data-id', appointment.id);

      node.querySelector('[data-client-name]').textContent = appointment.clientName;
      node.querySelector('[data-client-phone]').textContent = appointment.clientPhone;
      node.querySelector('[data-service]').textContent = appointment.service;
      node.querySelector('[data-date]').textContent = formatDate(appointment.date);
      node.querySelector('[data-time]').textContent = appointment.time;

      var statusPill = node.querySelector('[data-status]');
      var safeStatus = validateStatus(appointment.status);
      statusPill.textContent = safeStatus;
      statusPill.classList.add('status-pill--' + safeStatus);

      if (dataSource === 'api' && currentUser && currentUser.role !== 'admin') {
        var deleteButton = node.querySelector('[data-action="delete"]');
        deleteButton.disabled = true;
        deleteButton.title = 'Solo admin puede eliminar registros';
        deleteButton.classList.remove('btn--table-danger');
        deleteButton.classList.add('btn--table');
      }

      appointmentBody.appendChild(node);
    });
  }

  function renderKpi() {
    var today = new Date();
    var todayIso = today.toISOString().slice(0, 10);

    var totalToday = appointments.filter(function (appointment) {
      return appointment.date === todayIso;
    }).length;

    var totalPending = appointments.filter(function (appointment) {
      return appointment.status === 'pendiente' || appointment.status === 'confirmada';
    }).length;

    var totalCompleted = appointments.filter(function (appointment) {
      return appointment.status === 'completada';
    }).length;

    var uniqueClients = new Set(appointments.map(function (appointment) {
      return (appointment.clientName + '|' + appointment.clientPhone).toLowerCase();
    })).size;

    kpiToday.textContent = String(totalToday || 0);
    kpiPending.textContent = String(totalPending || 0);
    kpiCompleted.textContent = String(totalCompleted || 0);
    kpiClients.textContent = String(uniqueClients || 0);
  }

  function seedLocalDataIfEmpty() {
    if (appointments.length > 0) return;
    if (!DEV_MODE) return;

    appointments = [
      {
        id: 'seed-1',
        clientName: 'Camila Torres',
        clientPhone: '+57 300 222 1100',
        service: 'Valoracion inicial',
        date: new Date().toISOString().slice(0, 10),
        time: '09:30',
        status: 'pendiente',
        notes: 'Cliente nuevo',
        createdAt: new Date().toISOString()
      },
      {
        id: 'seed-2',
        clientName: 'Andres Velasquez',
        clientPhone: '+57 301 545 8832',
        service: 'Control de seguimiento',
        date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
        time: '15:00',
        status: 'confirmada',
        notes: '',
        createdAt: new Date().toISOString()
      }
    ];

    saveLocalAppointments();
  }

  async function refreshAppointments() {
    if (dataSource === 'api') {
      if (!authToken) {
        appointments = [];
        render();
        return;
      }

      appointments = await requestApi('/appointments');
    } else {
      appointments = loadLocalAppointments();
      seedLocalDataIfEmpty();
    }

    render();
  }

  function render() {
    sortAppointments();
    renderTable();
    renderKpi();
  }

  function initEvents() {
    authForm.addEventListener('submit', handleAuthSubmit);
    logoutButton.addEventListener('click', handleLogout);

    form.addEventListener('submit', handleSubmit);
    cancelEditButton.addEventListener('click', resetForm);

    searchInput.addEventListener('input', renderTable);
    filterStatusInput.addEventListener('change', renderTable);
    filterDateInput.addEventListener('change', renderTable);

    appointmentBody.addEventListener('click', handleRowAction);
  }

  async function init() {
    await detectApiAvailability();
    await validateApiSession();
    updateSessionUi();
    initEvents();
    await refreshAppointments();
  }

  init().catch(function () {
    showNotice('No fue posible inicializar el sistema.', 'error');
  });
})();
