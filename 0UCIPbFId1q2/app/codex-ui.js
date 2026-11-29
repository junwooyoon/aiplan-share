export const runActive = run => run && !['completed', 'failed', 'interrupted'].includes(run.status);

// Native events stay separate from the user's plan graph. All dynamic content is text.
export function createCodexUI({ onView, onError }) {
  const $ = id => document.getElementById(id);
  let events, current, signature = '';
  const element = (tag, text) => { const el = document.createElement(tag); if (text != null) el.textContent = text; return el; };
  async function control(action, input) {
    if (!current) return false;
    const id = current.id;
    try {
      const response = await fetch(`/api/plans/${id}/runtime/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || '실행 제어에 실패했습니다.');
      onView(result); return true;
    } catch (e) { onError(e.message, id); return false; }
  }
  function renderRequests(run) {
    const next = JSON.stringify([current.id, run.requests.map(q => q.id)]);
    if (signature === next) return; signature = next;
    const container = $('runtime-requests'); container.replaceChildren();
    for (const q of run.requests) {
      const questionRequest = q.method.includes('requestUserInput'), elicitation = q.method.includes('elicitation');
      const form = element('form'); form.className = 'runtime-request';
      form.append(element('strong', questionRequest ? 'Claude 질문' : elicitation ? '연결 도구의 입력 요청' : 'Claude 도구 승인 요청'));
      if (questionRequest) {
        for (const question of q.params.questions) {
          const label = element('label', question.question), input = element('input');
          input.required = true; input.type = question.isSecret ? 'password' : 'text'; input.autocomplete = 'off'; input.dataset.questionId = question.id;
          if (question.options?.length && !question.isSecret) {
            const list = element('datalist'); list.id = `options-${q.id}-${question.id}`; input.setAttribute('list', list.id);
            for (const o of question.options) { const option = element('option', o.description); option.value = o.label; list.append(option); }
            label.append(list);
          }
          label.append(input); form.append(label);
        }
      } else {
        if (q.params.message || q.params.reason) form.append(element('p', q.params.message || q.params.reason));
        const command = q.params.command || q.detail?.command;
        if (command) form.append(element('pre', typeof command === 'string' ? command : JSON.stringify(command)));
        if (q.params.cwd) form.append(element('p', `작업 폴더: ${q.params.cwd}`));
        if (q.params.grantRoot) form.append(element('p', `요청 경로: ${q.params.grantRoot}`));
        if (q.params.permissions) form.append(element('pre', JSON.stringify(q.params.permissions, null, 2)));
        for (const change of q.detail?.changes || []) { form.append(element('p', change.path)); if (change.diff) form.append(element('pre', change.diff)); }
        if (elicitation) {
          if (q.params.mode === 'url' && /^https?:\/\//.test(q.params.url || '')) {
            const link = element('a', '요청한 인증 페이지 열기'); link.href = q.params.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; form.append(link);
          } else {
            for (const [name, schema] of Object.entries(q.params.requestedSchema?.properties || {})) {
              const label = element('label', schema.title || schema.description || name);
              let input;
              if (schema.enum) { input = element('select'); for (const value of schema.enum) { const option = element('option', String(value)); option.value = String(value); input.append(option); } }
              else if (['object', 'array'].includes(schema.type)) { input = element('textarea'); input.value = schema.type === 'array' ? '[]' : '{}'; }
              else { input = element('input'); input.type = schema.type === 'boolean' ? 'checkbox' : ['number', 'integer'].includes(schema.type) ? 'number' : 'text'; if (schema.type === 'integer') input.step = '1'; }
              input.dataset.formField = name; input.dataset.fieldType = schema.type || 'string';
              input.required = q.params.requestedSchema?.required?.includes(name) && schema.type !== 'boolean';
              label.append(input); form.append(label);
            }
          }
        }
      }
      const actions = element('div'); actions.className = 'row';
      const decisions = questionRequest ? [['answer', '답변 전달']] : [['accept', '이번 요청 허용'], ['decline', '거절']];
      for (const [decision, label] of decisions) { const button = element('button', label); button.type = 'submit'; button.value = decision; actions.append(button); }
      form.append(actions);
      form.onsubmit = async event => {
        event.preventDefault();
        const answers = Object.fromEntries([...form.querySelectorAll('[data-question-id]')].map(input => [input.dataset.questionId, input.value]));
        const buttons = [...form.querySelectorAll('button')]; buttons.forEach(b => { b.disabled = true; });
        try {
          const content = {};
          for (const input of form.querySelectorAll('[data-form-field]')) {
            const type = input.dataset.fieldType;
            if (input.value === '' && !input.required && type !== 'boolean') continue;
            content[input.dataset.formField] = type === 'boolean' ? input.checked : ['number', 'integer'].includes(type) ? Number(input.value) : ['object', 'array'].includes(type) ? JSON.parse(input.value) : input.value;
          }
          if (!await control('respond', { requestId: q.id, decision: event.submitter?.value || decisions[0][0], answers, content: JSON.stringify(content) })) buttons.forEach(b => { b.disabled = false; });
        } catch (e) { onError(`입력 내용을 확인해 주세요. ${e.message}`, current.id); buttons.forEach(b => { b.disabled = false; }); }
      };
      container.append(form);
    }
  }
  return {
    connect(id, mock) {
      events?.close(); signature = '';
      if (mock) return;
      events = new EventSource(`/api/plans/${id}/runtime/events`);
      events.onmessage = event => { const result = JSON.parse(event.data); if (result.deleted) events.close(); else onView(result); };
    },
    render(rec) {
      // Progress is shown in the chat; this area only appears for approval requests.
      current = rec; const run = rec?.runtime;
      $('runtime-panel').hidden = !run?.requests?.length;
      if (!run) { $('runtime-requests').replaceChildren(); signature = ''; return; }
      renderRequests(run);
    },
  };
}
