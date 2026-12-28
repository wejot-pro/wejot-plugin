// 20261215-1：合并1203分享配额与1207保存确认、卷内重答，保留双方运行时能力。
/**
 * Survey Runtime - 问卷运行时环境（合并版）
 * 包含：数据层(survey-core) + 组件加载器(survey-runtime)
 *
 * 数据层职责：自动绑定题目事件、自动收集答案、提交数据、生成快照、文件上传
 * 组件加载器职责：自动加载组件 JS，设置平台环境
 *
 * 样本过程校验：宿主下发 sampleProcessQuestions 后，本文件只负责在目标题的答案首次完成或发生变化时，
 * 把「与最终提交同构」的累计答案 DTO 上报宿主（SAMPLE_PROCESS_ANSWERS_CHANGED）。甄别、配额判定与
 * 是否继续答题全部由服务端决定，本文件不做任何本地规则求值，也不发非样本信号。
 *
 * 版本:
 * 20261215-1（统一分享配额展示、实时刷新与保存确认后的卷内重答）
 * 20261207-1（自由模式保存确认后请求宿主页开启新一轮；保存回告超时不再视为成功）
 * 20260530-1（矩阵列title 取显示文本并与数字分值分离，rows/columns 用 rowTitle/columnTitle）
 * 20260602-2（修复上传题上传成功后答案缓存未同步到 file input dataset，导致必填校验通过 SurveyApp.getAnswer 读取时误判为空；保留矩阵列title 显示文本与数字分值分离）
 * 20260608-2（基于 20260608-1：collectSurveyData 增加 survey.title/description 收集，仅读 data-title="survey" / data-desc="description"）
 * 20260610-1（上传题支持多文件追加上传）
 * 20260616-1（修复多选/单选 getOptionLabelText 未剥离 .cb/.rd/.ci 装饰节点，避免 ✓ 混入选项文案）
 * 20260616-2（sanitizeSubmitRows：UPLOAD 提交体若含 blob: URL，从 SurveyAnswerState / input dataset 替换为 OSS 链接）
 * 20260706-1（submitAndStay/submit 透传 evalResult 展示字符串；自动读 __WJ_EVAL_RESULT__ / 标准 eval DOM）
 * 20260728-1（允许 SurveyRuntime.setLogicAnswer 显式标记的隐藏派生答案进入提交数据）
 * 20260729-2（配套新版 SurveyRuntime 结构化逻辑写入与统一动态题项契约）
 * 20260730-1（矩阵答案在 DOM fallback 与缓存命中时统一返回 value 行数组）
 * 20260730-2（支持宿主清空预览草稿，并将预览大纲定位转交分页运行时）
 * 20260823-1（支持宿主 postMessage 注入回答端 UI 文案 i18n）
 * 20260911-1（修复量表题 data-scale-value 读取异常）
 * 20260914-2（动态矩阵：按完整行结构刷新快照，修复最后一行子节点解析前被提前拍快照）
 * 20261014-1（样本过程校验版：移除旧版样本必选项本地筛查与 NON_SAMPLE_SIGNAL，改为按 sampleProcessQuestions
 *             上报累计正式答案 DTO；矩阵题补「全部可见行答完」门控，空答案从累计载荷中摘除；
 *             文本题只在失焦时上报一次，避免打字过程中的半截文本被 EQ 类判定误杀）
 * 20261016-1（基于 20261014-1：加入回答端上传提示 i18n、自定义 editorInjectUrl、预览定位与草稿重置）
 * 20261021-1（随机质量检查题注入版：宿主下发 INIT_QUALITY_CHECK_QUESTIONS 后，本文件按每题
 *             triggerAfterAnsweredCount 在对应正式题之后注入质检题，并把选项回传 QUALITY_CHECK_ANSWER；
 *             文字题与音频题共用同一套注入与校验，正确答案与次数判定均留在服务端）
 * 20261109-1（合并上传提示 i18n、编辑器地址、预览重置与随机质检；保留两侧运行时能力）
 */

// ===== 本地化（宿主 postMessage 注入） =====
var sbI18n = window.__SURVEY_I18N__ || {}
window.addEventListener('message', function (e) {
  if (e.data && e.data.action === 'setSurveyI18n' && e.data.map) {
    window.__SURVEY_I18N__ = Object.assign({}, window.__SURVEY_I18N__ || {}, e.data.map)
    sbI18n = window.__SURVEY_I18N__
  }
})
function sbT(key, fallback) {
  return (sbI18n && sbI18n[key] != null) ? sbI18n[key] : fallback
}
function _sf(key, fallback, params) {
  let msg = sbT(key, fallback)
  if (params) {
    Object.keys(params).forEach(function (k) {
      msg = msg.replace(new RegExp('\\{' + k + '\\}', 'g'), params[k])
    })
  }
  return msg
}

// ===== 常量 =====
const QUESTION_TYPES = {
  TEXTAREA: 1,
  RADIO: 8,
  CHECKBOX: 9,
  SCALE: 10,
  UPLOAD: 15,
  MATRIX_SCALE: 28,
  GENERIC: 39,
}

// 量表：兼容旧 DOM（data-option）与新骨架（仅 data-scale-value）
const SEL_SCALE_OPT_BASE = [
  '[data-survey-role="scale-group"] [data-option]',
  '[data-survey-role="scale-group"] [data-scale-value]',
]
const SEL_SCALE_OPT = SEL_SCALE_OPT_BASE.join(',')
const SEL_SCALE_ACTIVE = SEL_SCALE_OPT_BASE.flatMap(s => [
  `${s}.is-active`,
  `${s}[data-selected="true"]`,
  `${s}.sel`,
  `${s}.active`,
  `${s}.selected`,
]).join(', ')
// 矩阵选项选择器：优先标准结构，fallback 兼容 LLM 自定义 class（如 .sc）
const SEL_MATRIX_OPT_BASE = [
  '[data-survey-role="matrix-values"] [data-option]',
  '[data-survey-role="matrix-values"] [data-scale-value]',
  '[data-survey-role="matrix-group"] [data-scale-value]',
  '[data-survey-role="matrix-row"] [data-scale-value]',
  '[data-survey-role="matrix-group"] .sc',
  '[data-survey-role="matrix-row"] .sc',
]
const SEL_MATRIX_OPT = SEL_MATRIX_OPT_BASE.join(',')
const SEL_MATRIX_ACTIVE = SEL_MATRIX_OPT_BASE.flatMap(s => [
  `${s}.is-active`,
  `${s}[data-selected="true"]`,
  `${s}.sel`,
  `${s}.active`,
  `${s}.selected`,
]).join(', ')

function getCanonicalOptionLabel(option) {
  if (!option) return ''
  return String(option.getAttribute('data-option-schema-label') || getOptionLabelText(option) || '').trim()
}

function readQuestionItemCatalog(question, expectedSlot) {
  if (!question) return []
  const raw = question.getAttribute('data-question-item-catalog')
  if (!raw) return []
  try {
    const catalog = JSON.parse(raw)
    if (!catalog || catalog.slot !== expectedSlot || !Array.isArray(catalog.items)) return []
    return catalog.items
      .map(item => ({
        value: String((item && item.value) || '').trim(),
        schemaLabel: String((item && item.schemaLabel) || '').trim(),
      }))
      .filter(item => item.value && item.schemaLabel)
  } catch (e) {
    return []
  }
}

function isDynamicMatrixQuestion(question) {
  return !!question && question.getAttribute('data-dynamic-rows') === 'true'
}

function readActiveMatrixRowTitles(question) {
  if (!isDynamicMatrixQuestion(question)) return []
  const exposureRaw = question.getAttribute('data-question-item-exposure')
  if (exposureRaw) {
    try {
      const exposure = JSON.parse(exposureRaw)
      if (exposure && exposure.slot === 'matrixRows' && Array.isArray(exposure.items)) {
        const titles = exposure.items
          .map(item => String((item && (item.schemaLabel || item.label)) || '').trim())
          .filter(Boolean)
        if (titles.length > 0) return Array.from(new Set(titles))
      }
    } catch (e) {}
  }
  const titles = Array.from(
    question.querySelectorAll('[data-survey-role="matrix-group"] [data-survey-role="matrix-row"]'),
  )
    .map(row => String(row.getAttribute('data-matrix-row-label') || '').trim())
    .filter(Boolean)
  return Array.from(new Set(titles))
}

// 宿主透传的「可分享公开链接」（评测海报二维码 / 分享文案用）；由 INIT_SHARE_URL 写入，getShareUrl() 读取。
var _surveyShareUrl = ''

// ===== MessageChannel 初始化 =====
// 宿主通过 postMessage({ type: 'INIT_MESSAGE_CHANNEL' }, targetOrigin, [port2]) 传递 port2
window.addEventListener('message', async function (e) {
  if (e.data && e.data.type === 'INIT_MESSAGE_CHANNEL') {
    if (e.ports && e.ports[0]) {
      window.messagePort = e.ports[0]
      Logger.log('MessageChannel port2 已接收')

      // 在 MessageChannel 建立后，监听通过 port 发送的消息
      window.messagePort.addEventListener('message', function (event) {
        const data = event.data
        if (data && data.type === 'INIT_SAMPLE_PROCESS_QUESTIONS') {
          applySampleProcessQuestionsFromParent(data)
        }
        if (data && data.type === 'INIT_UPLOAD_CONSTRAINTS') {
          applyUploadConstraintsFromParent(data)
        }
        if (data && data.type === 'INIT_SHARE_URL') {
          if (data.url) _surveyShareUrl = String(data.url)
        }
        if (data && data.type === 'INIT_QUALITY_CHECK_QUESTIONS') {
          QualityCheckBridge.init(data.questions)
        }
        if (data && data.type === 'QUALITY_CHECK_RESULT') {
          QualityCheckBridge.result(data)
        }
        if (data && data.type === 'QUOTA_DISPLAY_INIT') {
          QuotaBridge.apply(data.quotaDisplay, data.quotaRefreshFailed)
        }
        if (data && data.type === 'QUALITY_CHECK_CLEAR') {
          QualityCheckBridge.clear()
        }
      })
      // 必须调用 start() 才能开始接收消息
      window.messagePort.start()
    }
  }
  // 兼容宿主直接 postMessage（未建立 MessageChannel 时）下发过程题
  if (e.data && e.data.type === 'INIT_SAMPLE_PROCESS_QUESTIONS') {
    applySampleProcessQuestionsFromParent(e.data)
  }
  // 兼容宿主直接 postMessage（未建立 MessageChannel 时）下发随机质检题
  if (e.data && e.data.type === 'QUOTA_DISPLAY_INIT') {
    QuotaBridge.apply(e.data.quotaDisplay, e.data.quotaRefreshFailed)
  }
  if (e.data && e.data.type === 'INIT_QUALITY_CHECK_QUESTIONS') {
    QualityCheckBridge.init(e.data.questions)
  }
  // 跨域 iframe 无法从宿主页操作 contentDocument，由 iframe 自己加载 editor-inject.js
  if (e.data && e.data.action === 'injectEditor') {
    restoreFullDynamicMatrixRowsForEditor()
    installDynamicMatrixEditorVisibilityStyle()
    const existingScript = document.querySelector('script[data-editor-inject]')
    if (existingScript) existingScript.remove()
    // Allow the host to select a debug/versioned editor injector; keep the CDN as the fallback.
    const injectUrl = (typeof e.data.editorInjectUrl === 'string' && e.data.editorInjectUrl.trim())
      ? e.data.editorInjectUrl
      : 'https://wejot-pro.oss-cn-shenzhen.aliyuncs.com/jscript/editor-inject.js'
    const cb = (typeof e.data._cb === 'number') ? e.data._cb : Date.now()
    const edScript = document.createElement('script')
    edScript.src = injectUrl + (injectUrl.indexOf('?') >= 0 ? '&' : '?') + 't=' + cb
    edScript.setAttribute('data-editor-inject', 'true')
    document.head.appendChild(edScript)
    edScript.onload = function () {
      window.postMessage({ action: 'initEdit' }, '*')
    }
    edScript.onerror = function () {
      Logger.error('editor-inject.js failed to load')
    }
  }
  if (e.data && e.data.action === 'resetPreview' && e.source === window.parent) {
    let clearedDraft = false
    let success = true
    try {
      if (window.SurveyRuntime && typeof window.SurveyRuntime.disableLocalDraftResume === 'function') {
        await window.SurveyRuntime.disableLocalDraftResume()
      }
      if (window.SurveyRuntime && typeof window.SurveyRuntime.clearLocalDraft === 'function') {
        await window.SurveyRuntime.clearLocalDraft()
        clearedDraft = true
      }
    } catch (error) {
      success = false
      console.error('[survey-core] Failed to clear the standard-survey preview draft', error)
    }
    try {
      if (typeof window.clearFreeAnswerDraft === 'function') {
        await window.clearFreeAnswerDraft()
        // Free-mode draft saving is debounced by 120 ms. Clear again after an old task could finish.
        await new Promise(resolve => setTimeout(resolve, 200))
        await window.clearFreeAnswerDraft()
        clearedDraft = true
      }
    } catch (error) {
      success = false
      console.error('[survey-core] Failed to clear the free-mode preview draft', error)
    }
    window.parent.postMessage(
      {
        action: 'resetPreviewComplete',
        requestId: e.data.requestId,
        success: success && clearedDraft,
      },
      '*',
    )
  }
})

// ===== 日志 =====
const Logger = {
  log(...args) {
    console.log('[survey-core]', ...args)
  },
  warn(...args) {
    console.warn('[survey-core]', ...args)
  },
  error(...args) {
    console.error('[survey-core]', ...args)
  },
}

function getUploadFilesFromValue(value) {
  if (!Array.isArray(value)) return []
  return value
    .map(file => {
      if (typeof file === 'string') {
        return { url: file, fileName: file.split('/').pop() || '' }
      }
      if (file && typeof file === 'object') {
        return {
          url: file.url || '',
          fileName: file.fileName || file.name || (file.url || '').split('/').pop() || '',
        }
      }
      return null
    })
    .filter(file => file && file.url)
}

function _isBlobUploadUrl(url) {
  return typeof url === 'string' && url.startsWith('blob:')
}

function _uploadSubmitFilesHaveBlob(files) {
  if (!Array.isArray(files)) return false
  return files.some(file => _isBlobUploadUrl(typeof file === 'string' ? file : file && file.url))
}

function _normalizeSubmitUploadFileEntries(files) {
  return getUploadFilesFromValue(files).map(file => ({
    url: file.url,
    fileName: file.fileName || (file.url || '').split('/').pop() || '',
  }))
}

/** 从 bridge 缓存或 DOM dataset 读取已上传的 OSS 链接（不含 blob:） */
function _resolveUploadFilesForSubmit(questionUuid, item) {
  if (questionUuid) {
    const cached = SurveyAnswerState.answers.find(a => a.questionUuid === questionUuid)
    const fromState = _normalizeSubmitUploadFileEntries(cached ? cached.value : [])
    const valid = fromState.filter(file => file.url && !_isBlobUploadUrl(file.url))
    if (valid.length > 0) return valid
  }

  const fileInput = item && item.querySelector('input[type="file"]')
  if (fileInput) {
    if (fileInput.dataset.uploadFiles) {
      try {
        const parsed = JSON.parse(fileInput.dataset.uploadFiles)
        const fromDataset = _normalizeSubmitUploadFileEntries(Array.isArray(parsed) ? parsed : [])
        const valid = fromDataset.filter(file => file.url && !_isBlobUploadUrl(file.url))
        if (valid.length > 0) return valid
      } catch (e) {}
    }
    if (fileInput.dataset.uploadUrl) {
      const fromUrl = fileInput.dataset.uploadUrl
        .split(',')
        .map(url => url.trim())
        .filter(url => url && !_isBlobUploadUrl(url))
      if (fromUrl.length > 0) {
        return fromUrl.map(url => ({ url, fileName: url.split('/').pop() || '' }))
      }
    }
  }

  return []
}

function syncUploadInputDataset(questionUuid, value) {
  if (!questionUuid) return
  let item = null
  try {
    item = document.querySelector(`[data-question][data-question-uuid="${CSS.escape(questionUuid)}"]`)
  } catch (e) {
    item = document.querySelector(`[data-question][data-question-uuid="${questionUuid}"]`)
  }
  const fileInput = item?.querySelector('input[type="file"]')
  if (!fileInput) return

  const files = getUploadFilesFromValue(value)
  if (files.length > 0) {
    fileInput.dataset.uploadUrl = files.map(file => file.url).join(',')
    fileInput.dataset.uploadFiles = JSON.stringify(files)
  } else {
    delete fileInput.dataset.uploadUrl
    delete fileInput.dataset.uploadFiles
  }

  // 同步渲染已上传文件列表 + 控制上传入口可见性
  if (item) renderUploadQuestionUI(item)
}

// ===== 上传题：限制读取 / 校验 / UI 渲染 =====

/**
 * 读取上传题的限制配置（来自题目根节点的 data-* 属性）
 * @param {HTMLElement} item
 * @returns {{ maxFileCount: number, maxFileSize: number, fileTypes: string[] }}
 *   - maxFileCount: 最多可上传文件数（默认 99，相当于不限制）
 *   - maxFileSize: 单文件最大体积，单位 KB（默认 10240 = 10MB）
 *   - fileTypes: 允许的扩展名数组（小写，去掉点），为空表示不限制
 */
function getUploadConstraints(item) {
  const rawCount = Number(item?.getAttribute('data-max-file-count'))
  const maxFileCount = Number.isFinite(rawCount) && rawCount > 0 ? rawCount : 99
  const rawSize = Number(item?.getAttribute('data-max-file-size'))
  const maxFileSize = Number.isFinite(rawSize) && rawSize > 0 ? rawSize : 10240
  const fileTypesStr = item?.getAttribute('data-file-types') || ''
  const fileTypes = fileTypesStr
    ? fileTypesStr
        .split(',')
        .map(t => t.trim().toLowerCase().replace(/^\./, ''))
        .filter(Boolean)
    : []
  return { maxFileCount, maxFileSize, fileTypes }
}

function _getFileExtension(name) {
  if (!name || typeof name !== 'string') return ''
  const idx = name.lastIndexOf('.')
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : ''
}

/**
 * 简易 toast，用于上传校验失败提示。复用页面 .nv-toast 容器（若存在），否则临时创建。
 */
function _uploadToast(msg) {
  if (!msg) return
  try {
    const el = document.createElement('div')
    el.textContent = msg
    el.style.cssText =
      'position:fixed;top:20px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,0.75);color:#fff;padding:10px 20px;border-radius:8px;font-size:14px;z-index:99999;transition:opacity .3s;max-width:80%;text-align:center;'
    document.body.appendChild(el)
    setTimeout(() => {
      el.style.opacity = '0'
      setTimeout(() => el.remove(), 300)
    }, 2200)
  } catch (e) {
    Logger.warn('upload toast 渲染失败:', e)
  }
}

// 上传题容器的 MutationObserver 注册表：避免对同一题反复 observe
const _uploadObservers = typeof WeakMap !== 'undefined' ? new WeakMap() : null
// 标记正在 apply 的题目：防止 _applyUploadEntryState 自身改写 .up 属性时再触发 labelObserver
const _uploadApplyingItems = typeof WeakSet !== 'undefined' ? new WeakSet() : null

/**
 * 维护上传题的「上传入口」位置与可见性。
 * 现场行为：组件渲染已上传文件时会插入 .up-card，并把上传入口 <label class="up"> 留在 .up-card 之前且隐藏。
 * 我们需要：
 *  1. 保留组件原 DOM 结构（不渲染额外文件名），保持原左对齐布局；
 *  2. 在 .qb 下建立 .up-wrap 容器（横向 flex + 8px gap），把所有 .up-card 和 .up 收纳进去，.up 永远位于末尾；
 *  3. 已上传文件数（SurveyAnswerState.answers 缓存）达到 data-max-file-count 时隐藏 .up 并禁用 input，否则强制显示；
 *  4. maxFileCount > 1 时给 input 加 multiple，允许一次选多个文件；
 *  5. 由于 .up-card 由其他组件异步插入到 .qb，使用 MutationObserver 监听 .qb，确保后续插入的 .up-card 能被搬入 .up-wrap。
 * @param {HTMLElement} item 题目根节点（data-question）
 */
function renderUploadQuestionUI(item) {
  if (!item) return
  const type = Number(item.getAttribute('data-question-type') || '0')
  if (type !== QUESTION_TYPES.UPLOAD && type !== 14) return
  const fileInput = item.querySelector('input[type="file"]')
  if (!fileInput) return

  _applyUploadEntryState(item)
  _ensureUploadObserver(item)
}

/**
 * 计算并应用 .up 入口的位置 / 可见性 / disabled 状态。
 * 同时确保 .qb 下存在 .up-wrap 容器：把所有 .up-card 和 .up 都收纳进去，横向排版、间距 8px。
 * @param {HTMLElement} item
 */
function _applyUploadEntryState(item) {
  const fileInput = item.querySelector('input[type="file"]')
  if (!fileInput) return
  const upLabel = fileInput.closest('label.up') || fileInput.closest('label')
  if (!upLabel) return
  if (_uploadApplyingItems) _uploadApplyingItems.add(item)

  // 兼容多层结构：.up 可能直接在 .qb 下，也可能已被包在 .up-wrap 里（HTML 模板或 bridge 之前的运行结果）
  let upWrap = upLabel.closest('.up-wrap')
  const qb = upWrap ? upWrap.parentElement : upLabel.parentElement
  if (!qb) return

  // 找/建 .up-wrap（横向 flex + 8px gap）
  if (!upWrap) {
    upWrap = qb.querySelector(':scope > .up-wrap')
    if (!upWrap) {
      upWrap = document.createElement('div')
      upWrap.className = 'up-wrap'
      upWrap.style.setProperty('display', 'flex', 'important')
      upWrap.style.setProperty('flex-direction', 'row', 'important')
      upWrap.style.setProperty('flex-wrap', 'wrap', 'important')
      upWrap.style.setProperty('align-items', 'flex-start', 'important')
      upWrap.style.setProperty('gap', '8px', 'important')
      qb.appendChild(upWrap)
    }
  }

  // 把 .qb 直接子节点里散落的 .up-card 全部移入 .up-wrap
  qb.querySelectorAll(':scope > .up-card').forEach(card => {
    upWrap.appendChild(card)
  })

  // 把 .up 移到 .up-wrap 末尾（位于所有 .up-card 之后）
  if (upWrap.lastElementChild !== upLabel) {
    upWrap.appendChild(upLabel)
  }

  const questionUuid = item.getAttribute('data-question-uuid') || ''
  const cached = SurveyAnswerState.answers.find(a => a.questionUuid === questionUuid)
  const cachedFiles = getUploadFilesFromValue(cached ? cached.value : [])
  // 以 UI 可见的 .up-card 数量为准（所见即所得，避免缓存与渲染时序错位）；
  // 若组件未渲染 .up-card，则用缓存数量兜底。
  const upCardCount = upWrap.querySelectorAll('.up-card').length
  const effectiveCount = upCardCount > 0 ? upCardCount : cachedFiles.length
  const { maxFileCount } = getUploadConstraints(item)
  const reachedLimit = effectiveCount >= maxFileCount

  // 已上传数达到上限：隐藏入口、禁用 input；未达上限：强制显示并可点击
  if (reachedLimit) {
    upLabel.style.setProperty('display', 'none', 'important')
  } else {
    upLabel.style.setProperty('display', 'flex', 'important')
    upLabel.style.removeProperty('visibility')
    upLabel.removeAttribute('hidden')
  }
  fileInput.disabled = reachedLimit

  if (maxFileCount > 1 && !fileInput.hasAttribute('multiple')) {
    fileInput.setAttribute('multiple', 'multiple')
  }

  Logger.log(
    '[upload]', questionUuid,
    'upCards=', upCardCount,
    'cached=', cachedFiles.length,
    'effective=', effectiveCount,
    'maxFileCount=', maxFileCount,
    'reachedLimit=', reachedLimit,
  )

  // 释放 apply 标记，让 labelObserver 重新生效（用 rAF 确保在本帧的 mutation 通知派发之后）
  if (_uploadApplyingItems) {
    const release = () => { _uploadApplyingItems.delete(item) }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(release)
    else setTimeout(release, 0)
  }
}

/**
 * 监听 .up 所在容器的子节点变化（.up-card 异步插入），插入后重新整理 .up 的位置/可见性。
 * @param {HTMLElement} item
 */
function _ensureUploadObserver(item) {
  if (!item || typeof MutationObserver === 'undefined') return
  if (_uploadObservers && _uploadObservers.has(item)) return
  const fileInput = item.querySelector('input[type="file"]')
  if (!fileInput) return
  const upLabel = fileInput.closest('label.up') || fileInput.closest('label')
  if (!upLabel || !upLabel.parentElement) return
  // 监听 .qb 与 .up-wrap：组件会把新的 .up-card 异步插入到 .qb 或 .up-wrap 直接子节点里
  const upWrap = upLabel.closest('.up-wrap')
  const qb = upWrap ? upWrap.parentElement : upLabel.parentElement
  if (!qb) return

  let scheduled = false
  const schedule = () => {
    if (scheduled) return
    scheduled = true
    const run = () => {
      scheduled = false
      _applyUploadEntryState(item)
    }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run)
    else setTimeout(run, 0)
  }

  // 1) .qb 子节点变化（组件异步插入的 .up-card）
  const containerObserver = new MutationObserver(schedule)
  containerObserver.observe(qb, { childList: true, subtree: false })

  // 2) .up-wrap 子节点变化（若组件直接往 .up-wrap 插或者删 .up）
  let wrapObserver = null
  if (upWrap) {
    wrapObserver = new MutationObserver(schedule)
    wrapObserver.observe(upWrap, { childList: true, subtree: false })
  }

  // 3) .up 自身属性变化（防止外部把 .up 改成 display:none / hidden）
  const labelObserver = new MutationObserver(() => {
    if (_uploadApplyingItems && _uploadApplyingItems.has(item)) return
    schedule()
  })
  labelObserver.observe(upLabel, { attributes: true, attributeFilter: ['style', 'hidden', 'class'] })

  if (_uploadObservers) _uploadObservers.set(item, { containerObserver, wrapObserver, labelObserver })
}

/**
 * 从答案缓存中移除某个已上传文件，并触发 UI 重渲染。
 * @param {string} questionUuid
 * @param {number} index
 */
function removeUploadFile(questionUuid, index) {
  if (!questionUuid || !Number.isInteger(index) || index < 0) return
  const entry = SurveyAnswerState.answers.find(a => a.questionUuid === questionUuid)
  const current = entry && Array.isArray(entry.value) ? entry.value.slice() : []
  if (index >= current.length) return
  current.splice(index, 1)
  // 推断题型：优先用 entry，否则从 DOM
  let typeNum = entry ? entry.questionType : QUESTION_TYPES.UPLOAD
  if (!typeNum) {
    let domItem = null
    try {
      domItem = document.querySelector(`[data-question][data-question-uuid="${CSS.escape(questionUuid)}"]`)
    } catch (e) {
      domItem = document.querySelector(`[data-question][data-question-uuid="${questionUuid}"]`)
    }
    if (domItem) typeNum = Number(domItem.getAttribute('data-question-type'))
  }
  saveAnswerLocal(questionUuid, typeNum || QUESTION_TYPES.UPLOAD, current)
}

// ===== 全局状态 =====
const SurveyAnswerState = {
  answers: [], // [{ questionUuid, questionType, value, timestamp }]
  isSubmitting: false,
  persistedForRestart: false,
  restartPromise: null,
  // 样本过程校验：宿主下发的目标题（sampleProcessQuestions 中 source=QUESTION 的部分）
  sampleProcessTargets: [], // [{ questionUuid }]
  sampleProcessTargetUuids: null, // Set<string>；null 表示宿主未下发过程题
  sampleProcessSignature: '', // 上次上报载荷签名，用于去重
  sampleProcessUnbind: null, // 答案变化订阅的解绑函数
}

// ===== 样本过程校验（宿主下发目标题；本文件只上报与最终提交同构的累计答案）=====
/**
 * 宿主下发需要做过程校验的目标题（sampleProcessQuestions 中 source=QUESTION 的部分）。
 * 本文件不接收、不存储、不求值任何甄别或配额规则，也不做"答案是否符合条件"的本地判断：
 * 只负责在目标题答案首次完成或发生变化时，把累计正式答案交给宿主，由宿主调服务端判定。
 * 支持的过程题型与后端甄别配置一致：单选、多选、文本、量表、矩阵量表。
 *
 * @param {Object} data { type: 'INIT_SAMPLE_PROCESS_QUESTIONS', questions: SampleProcessQuestionVo[] }
 */
function applySampleProcessQuestionsFromParent(data) {
  const questions = data && Array.isArray(data.questions) ? data.questions : []
  SurveyAnswerState.sampleProcessTargets = questions
    .filter(question => question && question.source === 'QUESTION' && question.questionUuid)
    .map(question => ({ questionUuid: String(question.questionUuid) }))
  const targets = SurveyAnswerState.sampleProcessTargets
  SurveyAnswerState.sampleProcessTargetUuids = targets.length
    ? new Set(targets.map(target => target.questionUuid))
    : null
  SurveyAnswerState.sampleProcessSignature = ''
  bindSampleProcessAnswerListener()
  Logger.log(
    '已注入样本过程题，目标题数:',
    targets.length,
    targets.map(target => target.questionUuid),
  )
}

function isSampleProcessTarget(questionUuid) {
  const targets = SurveyAnswerState.sampleProcessTargetUuids
  return !!targets && targets.has(String(questionUuid || ''))
}

function sampleProcessQuestionElement(questionUuid) {
  try {
    return document.querySelector(`[data-question][data-question-uuid="${CSS.escape(questionUuid)}"]`)
  } catch (e) {
    return document.querySelector(`[data-question][data-question-uuid="${questionUuid}"]`)
  }
}

/** 矩阵题当前可见行标题：动态矩阵按已暴露集合，静态矩阵按 DOM 可见行 */
function sampleProcessVisibleMatrixRows(item) {
  if (!item) return []
  if (item.getAttribute('data-dynamic-rows') === 'true') {
    try {
      const exposure = JSON.parse(item.getAttribute('data-question-item-exposure') || '')
      if (exposure && exposure.slot === 'matrixRows' && Array.isArray(exposure.items)) {
        const titles = exposure.items
          .map(entry => String((entry && (entry.schemaLabel || entry.label)) || '').trim())
          .filter(Boolean)
        if (titles.length) return Array.from(new Set(titles))
      }
    } catch (e) {}
  }
  return Array.from(item.querySelectorAll('[data-survey-role="matrix-row"]'))
    .filter(row => row.getAttribute('data-logic-visible') !== 'false' && !row.hidden)
    .map(row => String(row.getAttribute('data-matrix-row-label') || row.getAttribute('data-matrix-row') || '').trim())
    .filter(Boolean)
}

/** 文本题兜底直读：基座只在 data-question-type=1 时写答案缓存，多行文本（旧模板 code=3）需从 DOM 读 */
function sampleProcessDomTextValue(item) {
  if (!item) return ''
  const field =
    item.querySelector('[data-input-type="text"]') || item.querySelector('textarea, input[type="text"]')
  if (!field) return ''
  return field.value !== undefined ? String(field.value) : String(field.textContent || '')
}

/**
 * 目标题当前的同构答案数据体；未形成完整答案时返回 null（该题从本次载荷中摘除，避免半截答案参与判定）。
 *
 * @param {string} questionUuid
 * @returns {Object|null} 与最终提交同构的 SurveyAnswerBaseDto
 */
function sampleProcessAnswerData(questionUuid) {
  const item = sampleProcessQuestionElement(questionUuid)
  if (!item) return null
  const questionType = Number(item.getAttribute('data-question-type') || '0')
  const cached = SurveyAnswerState.answers.find(answer => answer.questionUuid === questionUuid)
  const cachedValue = cached ? cached.value : null

  if (questionType === QUESTION_TYPES.RADIO || questionType === QUESTION_TYPES.CHECKBOX) {
    const data = buildAnswerData(questionUuid, questionType, cachedValue, item)
    return data.options && data.options.length > 0 ? data : null
  }
  if (questionType === QUESTION_TYPES.TEXTAREA || questionType === 3) {
    const text = typeof cachedValue === 'string' ? cachedValue : sampleProcessDomTextValue(item)
    return text.trim() ? { questionUuid, questionType: 'TEXTAREA', value: text, textId: null } : null
  }
  if (questionType === QUESTION_TYPES.SCALE) {
    const data = buildAnswerData(questionUuid, questionType, cachedValue, item)
    return _isValidSubmitScore(data.score) ? data : null
  }
  if (questionType === QUESTION_TYPES.MATRIX_SCALE) {
    const rows = Array.isArray(cachedValue) ? cachedValue : []
    if (rows.length === 0) return null
    const expectedRows = sampleProcessVisibleMatrixRows(item)
    const answeredRows = new Set(
      rows.map(row => String((row && row.rowTitle) || '').trim()).filter(Boolean),
    )
    // 矩阵必须"当前可见行全部答完"才算完整答案：基座每答一行就派发一次，半截数组不能上报
    if (expectedRows.length > 0 && !expectedRows.every(rowTitle => answeredRows.has(rowTitle))) return null
    const data = buildAnswerData(questionUuid, questionType, rows, item)
    return data.matrixScaleAnswers && data.matrixScaleAnswers.length > 0 ? data : null
  }
  return null
}

/** 累计答案载荷：只包含当前已形成完整答案的目标题 */
function collectSampleProcessAnswers() {
  const surveyAnswers = []
  SurveyAnswerState.sampleProcessTargets.forEach(target => {
    const data = sampleProcessAnswerData(target.questionUuid)
    if (data) surveyAnswers.push({ data })
  })
  return surveyAnswers
}

/**
 * 上报累计答案；与上次载荷相同时不重复上报。
 *
 * @param {string} changedQuestionUuid 本次变化的题目 UUID
 */
function reportSampleProcessAnswers(changedQuestionUuid) {
  if (!SurveyAnswerState.sampleProcessTargetUuids) return
  const surveyAnswers = collectSampleProcessAnswers()
  const signature = JSON.stringify(surveyAnswers)
  if (signature === SurveyAnswerState.sampleProcessSignature) return
  SurveyAnswerState.sampleProcessSignature = signature
  const payload = {
    type: 'SAMPLE_PROCESS_ANSWERS_CHANGED',
    changedQuestionUuid: String(changedQuestionUuid || ''),
    surveyAnswers,
  }
  if (window.messagePort) window.messagePort.postMessage(payload)
  else window.parent.postMessage(payload, '*')
  Logger.log('已上报样本过程答案:', changedQuestionUuid, surveyAnswers.length)
}

/** 文本类题型（单行/多行实测都是 1，旧模板多行为 3）：只有失焦才算"答案写完" */
const SAMPLE_PROCESS_TEXT_QUESTION_TYPES = [1, 3]

function isSampleProcessTextQuestionType(type) {
  return SAMPLE_PROCESS_TEXT_QUESTION_TYPES.indexOf(Number(type)) >= 0
}

/**
 * 订阅目标题答案变化。
 * - 单选/多选/量表/矩阵/自定义组件：基座写答案缓存后派发 surveyAnswerChanged，一次交互即一次完整答案；
 * - 文本题：只在失焦（用户认为这题写完）上报一次。基座对 type=1 是每次 input 都写缓存并派发事件，
 *   若在这里放行，打字过程就会把半截文本当最终答案上报——文本甄别符含 EQ，
 *   半截值几乎必然判不中而被直接拒绝。多行文本（旧模板 code=3）不写缓存，同样走失焦。
 */
function bindSampleProcessAnswerListener() {
  if (SurveyAnswerState.sampleProcessUnbind) return
  const answerHandler = event => {
    const detail = event && event.detail ? event.detail : {}
    if (!isSampleProcessTarget(detail.questionUuid)) return
    if (isSampleProcessTextQuestionType(detail.questionType)) return
    reportSampleProcessAnswers(detail.questionUuid)
  }
  const textBlurHandler = event => {
    const field =
      event.target && event.target.closest ? event.target.closest('[data-input-type="text"]') : null
    const item = field && field.closest ? field.closest('[data-question]') : null
    if (!item) return
    const questionUuid = String(item.getAttribute('data-question-uuid') || '')
    if (!isSampleProcessTarget(questionUuid)) return
    if (!isSampleProcessTextQuestionType(item.getAttribute('data-question-type'))) return
    reportSampleProcessAnswers(questionUuid)
  }
  document.addEventListener('surveyAnswerChanged', answerHandler)
  // blur 不冒泡，必须用捕获阶段监听才能代理到 document
  document.addEventListener('blur', textBlurHandler, true)
  SurveyAnswerState.sampleProcessUnbind = function () {
    document.removeEventListener('surveyAnswerChanged', answerHandler)
    document.removeEventListener('blur', textBlurHandler, true)
  }
}

/**
 * 接收宿主页传入的上传题限制，patch 到对应题目根节点的 data-* 属性。
 * payload 形态二选一：
 *   1. { type: 'INIT_UPLOAD_CONSTRAINTS', uploadConstraints: { [uuid]: { maxFileCount, maxFileSize, fileTypes } } }
 *   2. { type: 'INIT_UPLOAD_CONSTRAINTS', uploadQuestions: [{ uuid, maxFileCount, maxFileSize, fileTypes }, ...] }
 * 任一字段可为 JSON 字符串。
 */
function applyUploadConstraintsFromParent(data) {
  let constraints = data?.uploadConstraints
  let list = data?.uploadQuestions

  if (typeof constraints === 'string') {
    try { constraints = JSON.parse(constraints) } catch (err) { Logger.warn('uploadConstraints JSON 解析失败:', err); constraints = null }
  }
  if (typeof list === 'string') {
    try { list = JSON.parse(list) } catch (err) { Logger.warn('uploadQuestions JSON 解析失败:', err); list = null }
  }

  const map = {}
  if (Array.isArray(list)) {
    list.forEach(item => {
      const uuid = item && (item.uuid || item.questionUuid)
      if (uuid) map[uuid] = item
    })
  }
  if (constraints && typeof constraints === 'object' && !Array.isArray(constraints)) {
    Object.keys(constraints).forEach(uuid => { map[uuid] = constraints[uuid] })
  }

  const uuids = Object.keys(map)
  if (uuids.length === 0) return

  let patched = 0
  uuids.forEach(uuid => {
    let item = null
    try {
      item = document.querySelector(`[data-question][data-question-uuid="${CSS.escape(uuid)}"]`)
    } catch (e) {
      item = document.querySelector(`[data-question][data-question-uuid="${uuid}"]`)
    }
    if (!item) return
    const cfg = map[uuid] || {}
    const maxCount = Number(cfg.maxFileCount)
    if (Number.isFinite(maxCount) && maxCount > 0) {
      item.setAttribute('data-max-file-count', String(maxCount))
    }
    const maxSize = Number(cfg.maxFileSize)
    if (Number.isFinite(maxSize) && maxSize > 0) {
      item.setAttribute('data-max-file-size', String(maxSize))
    }
    if (Array.isArray(cfg.fileTypes) && cfg.fileTypes.length > 0) {
      item.setAttribute('data-file-types', cfg.fileTypes.join(','))
    } else if (typeof cfg.fileTypes === 'string' && cfg.fileTypes.trim()) {
      item.setAttribute('data-file-types', cfg.fileTypes.trim())
    }
    renderUploadQuestionUI(item)
    patched += 1
  })
  Logger.log('已注入 uploadConstraints，命中题目数:', patched, '/', uuids.length)
}

// ===== 答案读取器（按题型）=====
const AnswerReader = {
  /** 读取单选答案 */
  radio(item) {
    const checked = item.querySelector('input[type="radio"]:checked')
    if (!checked) return null
    let opt = checked.closest('[data-option]')
    // fallback：若 input 被 CSS 隐藏或脱离标准层级，尝试父元素
    if (!opt && checked.parentElement && checked.parentElement.hasAttribute('data-option')) {
      opt = checked.parentElement
    }
    const isOther = opt && opt.hasAttribute('data-option-other')
    const otherInput = isOther ? opt.querySelector('[data-other-input]') : null
    const otherText = otherInput ? otherInput.value.trim() : null
    return {
      optionValue: opt ? opt.getAttribute('data-option-value') : null,
      value: opt ? getOptionLabelText(opt) : checked.value,
      schemaLabel: opt ? getCanonicalOptionLabel(opt) : checked.value,
      otherText: otherText || null,
    }
  },

  /** 读取多选答案 */
  checkbox(item) {
    const checked = item.querySelectorAll('input[type="checkbox"]:checked')
    const optionValues = []
    const values = []
    const otherTexts = []
    const schemaLabels = []
    checked.forEach(input => {
      let opt = input.closest('[data-option]')
      if (!opt && input.parentElement && input.parentElement.hasAttribute('data-option')) {
        opt = input.parentElement
      }
      if (opt) {
        const isOther = opt.hasAttribute('data-option-other')
        const otherInput = isOther ? opt.querySelector('[data-other-input]') : null
        const otherText = otherInput ? otherInput.value.trim() : null
        optionValues.push(opt.getAttribute('data-option-value') || input.value)
        values.push(getOptionLabelText(opt) || input.value)
        schemaLabels.push(getCanonicalOptionLabel(opt) || input.value)
        otherTexts.push(otherText || null)
      } else {
        optionValues.push(input.value)
        values.push(input.value)
        schemaLabels.push(input.value)
        otherTexts.push(null)
      }
    })
    return { optionValues, value: values, schemaLabels, otherTexts }
  },

  /** 读取文本答案 */
  textarea(item) {
    const input = item.querySelector('[data-input-type="text"]')
    if (!input) return null
    if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
      return input.value
    }
    return input.textContent || ''
  },

  /** 读取量表答案 */
  scale(item) {
    const selected = item.querySelector(SEL_SCALE_ACTIVE)
    if (!selected) return null
    return parseScaleValue(selected)
  },

  /** 读取矩阵量表答案 */
  matrixScale(item) {
    // 优先标准结构，fallback 遍历 matrix-group 子元素或带 data-matrix-row-label 的元素
    let rows = item.querySelectorAll('[data-survey-role="matrix-group"] [data-survey-role="matrix-row"]')
    if (!rows.length) {
      const group = item.querySelector('[data-survey-role="matrix-group"]')
      if (group) {
        rows = group.querySelectorAll('[data-matrix-row-label]')
        if (!rows.length) rows = group.children
      }
    }
    const result = []
    rows.forEach(row => {
      const rowTitle = row.getAttribute('data-matrix-row-label') || row.getAttribute('data-matrix-row')
      if (!rowTitle) return
      const selected = row.querySelector(SEL_MATRIX_ACTIVE)
      if (!selected) return
      const score = parseScaleValue(selected)
      if (score !== null) {
        result.push({ rowTitle, score })
      }
    })
    return result
  },

  /** 读取上传文件答案 */
  upload(item) {
    // 上传题答案由 SurveyDataBridge.uploadFile 返回后手动存入
    const questionUuid = item.getAttribute('data-question-uuid')
    const existing = SurveyAnswerState.answers.find(a => a.questionUuid === questionUuid)
    return existing ? existing.value : []
  },

  /** 读取自定义题答案 */
  generic(item) {
    const existing = SurveyAnswerState.answers.find(a => a.questionUuid === item.getAttribute('data-question-uuid'))
    return existing ? existing.value : null
  },
}

/** 从元素解析量表分值 */
function parseScaleValue(el) {
  const raw = el.getAttribute('data-scale-value') || el.textContent.trim()
  const n = Number.parseFloat(raw)
  return Number.isNaN(n) ? null : n
}

/** 根据题型读取答案 */
function readAnswerByType(item, type) {
  const t = Number(type)
  switch (t) {
    case QUESTION_TYPES.RADIO:
      return AnswerReader.radio(item)
    case QUESTION_TYPES.CHECKBOX:
      return AnswerReader.checkbox(item)
    case QUESTION_TYPES.TEXTAREA:
      return AnswerReader.textarea(item)
    case 3:
      return AnswerReader.textarea(item) // 多行文本（旧模板兼容）
    case QUESTION_TYPES.SCALE:
      return AnswerReader.scale(item)
    case QUESTION_TYPES.MATRIX_SCALE:
      return AnswerReader.matrixScale(item)
    case QUESTION_TYPES.UPLOAD:
      return AnswerReader.upload(item)
    case 14:
      return AnswerReader.upload(item) // 图片上传（旧模板兼容）
    case QUESTION_TYPES.GENERIC:
      return AnswerReader.generic(item)
    default:
      return null
  }
}

/** 判断答案是否为空 */
function isEmptyAnswer(value) {
  if (value === null || value === undefined) return true
  if (typeof value === 'string') return value.trim() === ''
  if (Array.isArray(value)) return value.length === 0
  if (typeof value === 'object') return Object.keys(value).length === 0
  return false
}

// ===== 答案存储 =====
function saveAnswerLocal(questionUuid, questionType, value) {
  const idx = SurveyAnswerState.answers.findIndex(a => a.questionUuid === questionUuid)
  const entry = {
    questionUuid,
    questionType: Number(questionType),
    value,
    timestamp: Date.now(),
  }
  if (idx >= 0) {
    SurveyAnswerState.answers[idx] = entry
  } else {
    SurveyAnswerState.answers.push(entry)
  }
  if (Number(questionType) === QUESTION_TYPES.UPLOAD || Number(questionType) === 14) {
    syncUploadInputDataset(questionUuid, value)
  }

  // 通过 SurveyApp API 通知 UI 层更新状态，不直接操作 DOM
  Logger.log(
    'SurveyApp 检查:',
    typeof window.SurveyApp,
    window.SurveyApp ? typeof window.SurveyApp.setCustomValue : 'N/A',
  )
  if (typeof window.SurveyApp !== 'undefined' && window.SurveyApp.setCustomValue) {
    try {
      window.SurveyApp.setCustomValue(questionUuid, value)
      Logger.log('SurveyApp.setCustomValue 调用成功')
    } catch (e) {
      Logger.warn('SurveyApp.setCustomValue 调用失败:', e)
    }
  } else {
    Logger.warn('SurveyApp 不可用，跳过 UI 通知')
  }

  // 派发答案变化事件（供外部监听）
  // 统一 detail.value 格式。radio/checkbox 的 AnswerReader 返回 { optionValue(s), value } 对象，
  // 事件派发时提取 value 字段（字符串/数组），与 survey-ui.js 的 dispatch 格式保持一致。
  // 签名短路：同一题目值未变时不重复派发，防止 LLM 逻辑震荡。
  try {
    const sigStore = saveAnswerLocal._lastSignatures || (saveAnswerLocal._lastSignatures = {})
    let sig = value
    if (typeof value === 'object' && value !== null) {
      try {
        sig = JSON.stringify(value)
      } catch (e) {}
    }
    if (sigStore[questionUuid] === sig) {
      Logger.log('签名相同，跳过重复事件:', questionUuid)
    } else {
      sigStore[questionUuid] = sig
      let eventValue = value
      if (value && typeof value === 'object' && !Array.isArray(value) && value.value !== undefined) {
        eventValue = value.value
      }
      const detail = {
        questionUuid,
        questionType: Number(questionType),
        value: eventValue,
        rawValue: value,
      }
      // "其它"选项：附加 otherText 到事件 detail
      if (value && typeof value === 'object' && !Array.isArray(value) && value.otherText) {
        detail.otherText = value.otherText
      }
      if (value && typeof value === 'object' && Array.isArray(value.otherTexts)) {
        detail.otherTexts = value.otherTexts
      }
      document.dispatchEvent(
        new CustomEvent('surveyAnswerChanged', {
          detail: detail,
        }),
      )
    }
  } catch (e) {}

  Logger.log('答案已保存:', questionUuid, value)
}

// ===== 自动事件绑定 =====
function autoBindQuestions() {
  const container =
    document.querySelector('[data-survey-role="survey"]') || document.querySelector('.sh') || document.body
  if (!container) {
    Logger.warn('未找到问卷容器，自动绑定失败')
    return
  }

  // 单选/多选 change（比 click 更可靠，不受 survey-ui.js 拦截影响）
  container.addEventListener('change', e => {
    const input = e.target.closest('input[type="radio"], input[type="checkbox"]')
    if (!input) return
    let opt = input.closest('[data-option]')
    if (!opt && input.parentElement && input.parentElement.hasAttribute('data-option')) {
      opt = input.parentElement
    }
    if (!opt) return
    const item = opt.closest('[data-question]')
    if (!item) return
    const type = Number(item.getAttribute('data-question-type'))

    if (type === QUESTION_TYPES.RADIO && input.type === 'radio' && input.checked) {
      const answer = AnswerReader.radio(item)
      if (answer) saveAnswerLocal(item.getAttribute('data-question-uuid'), type, answer)
    } else if (type === QUESTION_TYPES.CHECKBOX && input.type === 'checkbox') {
      const answer = AnswerReader.checkbox(item)
      if (answer) saveAnswerLocal(item.getAttribute('data-question-uuid'), type, answer)
    }
  })

  // 量表题点击 — 直接读被点击元素的值，不事后搜 .sel（避免与 survey-ui.js 时序竞争）
  container.addEventListener('click', e => {
    const sc = e.target.closest(SEL_SCALE_OPT)
    if (!sc) return
    const item = sc.closest('[data-question]')
    if (!item) return
    const type = Number(item.getAttribute('data-question-type'))
    if (type !== QUESTION_TYPES.SCALE) return

    const score = parseScaleValue(sc)
    if (score !== null) saveAnswerLocal(item.getAttribute('data-question-uuid'), type, score)
  })

  // 矩阵量表题点击 — 直接读被点击元素的值，合并已有行答案
  container.addEventListener('click', e => {
    const sc = e.target.closest(SEL_MATRIX_OPT)
    if (!sc) return
    let row = sc.closest('[data-survey-role="matrix-row"]')
    if (!row && sc.parentElement) {
      // fallback：尝试父元素链中带有 matrix-row 标记的元素
      row = sc.parentElement.closest('[data-survey-role="matrix-row"]')
    }
    if (!row) return
    const item = sc.closest('[data-question]')
    if (!item) return
    const type = Number(item.getAttribute('data-question-type'))
    if (type !== QUESTION_TYPES.MATRIX_SCALE) return

    const rowTitle = row.getAttribute('data-matrix-row-label') || row.getAttribute('data-matrix-row')
    if (!rowTitle) return
    const score = parseScaleValue(sc)
    if (score === null) return

    const questionUuid = item.getAttribute('data-question-uuid')
    const cached = SurveyAnswerState.answers.find(a => a.questionUuid === questionUuid)
    let merged = []
    if (cached && Array.isArray(cached.value)) {
      merged = cached.value.filter(r => r.rowTitle !== rowTitle)
    }
    merged.push({ rowTitle, score })
    saveAnswerLocal(questionUuid, type, merged)
  })

  // 文本输入
  container.addEventListener('input', e => {
    const input = e.target.closest('[data-input-type="text"]')
    if (!input) return
    const item = input.closest('[data-question]')
    if (!item) return
    const type = Number(item.getAttribute('data-question-type'))
    if (type !== QUESTION_TYPES.TEXTAREA) return

    const answer = input.value !== undefined ? input.value : input.textContent || ''
    saveAnswerLocal(item.getAttribute('data-question-uuid'), type, answer)
  })

  // "其它"选项输入框输入
  container.addEventListener('input', e => {
    const otherInput = e.target.closest('[data-other-input]')
    if (!otherInput) return
    const item = otherInput.closest('[data-question]')
    if (!item) return
    const type = Number(item.getAttribute('data-question-type'))

    if (type === QUESTION_TYPES.RADIO) {
      const answer = AnswerReader.radio(item)
      if (answer) saveAnswerLocal(item.getAttribute('data-question-uuid'), type, answer)
    } else if (type === QUESTION_TYPES.CHECKBOX) {
      const answer = AnswerReader.checkbox(item)
      if (answer) saveAnswerLocal(item.getAttribute('data-question-uuid'), type, answer)
    }
  })

  // 文件上传
  container.addEventListener('change', async e => {
    const fileInput = e.target.closest('input[type="file"]')
    if (!fileInput) return
    const item = fileInput.closest('[data-question]')
    if (!item) return
    const type = Number(item.getAttribute('data-question-type'))
    if (type !== QUESTION_TYPES.UPLOAD && type !== 14) return

    const questionId = item.getAttribute('data-question-uuid')
    const selected = [...(fileInput.files || [])]
    if (selected.length === 0) return

    // 读取限制并基于已有文件数判断剩余可上传配额
    const { maxFileCount, maxFileSize, fileTypes } = getUploadConstraints(item)
    const existing = SurveyAnswerState.answers.find(a => a.questionUuid === questionId)
    const current = existing && Array.isArray(existing.value) ? existing.value.slice() : []
    const remaining = Math.max(0, maxFileCount - current.length)

    // 已达上限：直接拦截
    if (remaining <= 0) {
      _uploadToast(_sf('SurveyRuntime.Upload Max Count', '最多只能上传 {count} 个文件', { count: maxFileCount }))
      fileInput.value = ''
      return
    }

    // 数量超限：截断到剩余配额，并提示
    let candidates = selected
    if (selected.length > remaining) {
      _uploadToast(_sf('SurveyRuntime.Upload Max Count Keep', '最多只能上传 {count} 个文件，仅保留前 {keep} 个', { count: maxFileCount, keep: remaining }))
      candidates = selected.slice(0, remaining)
    }

    // 类型 / 大小校验
    const valid = []
    const rejected = []
    for (const file of candidates) {
      const ext = _getFileExtension(file.name)
      if (fileTypes.length > 0 && ext && !fileTypes.includes(ext)) {
        rejected.push({ file, reason: _sf('SurveyRuntime.Upload Unsupported Type', '不支持的文件类型 .{ext}', { ext }) })
        continue
      }
      if (Number.isFinite(maxFileSize) && file.size > maxFileSize * 1024) {
        rejected.push({ file, reason: _sf('SurveyRuntime.Upload Too Large', '文件 {name} 超过 {size}KB 限制', { name: file.name, size: maxFileSize }) })
        continue
      }
      valid.push(file)
    }
    if (rejected.length > 0) {
      _uploadToast(rejected[0].reason)
    }

    if (valid.length === 0) {
      fileInput.value = ''
      return
    }

    const uploaded = []
    for (const file of valid) {
      try {
        const result = await API.uploadFiles(file, questionId)
        uploaded.push(result)
      } catch (err) {
        Logger.error('文件上传失败:', err)
        _uploadToast(_sf('SurveyRuntime.Upload File Failed', '文件 {name} 上传失败', { name: file.name }))
      }
    }

    // 重新读取最新缓存（避免并发上传期间状态被覆盖）
    const latest = SurveyAnswerState.answers.find(a => a.questionUuid === questionId)
    const latestCurrent = latest && Array.isArray(latest.value) ? latest.value.slice() : current
    const merged = latestCurrent.concat(uploaded)
    saveAnswerLocal(questionId, type, merged)

    // 重置 file input，允许再次选择相同文件名
    fileInput.value = ''
  })

  // 初始化：根据已有答案设置上传题 input 的 disabled / multiple 状态
  container.querySelectorAll('[data-question]').forEach(q => {
    const t = Number(q.getAttribute('data-question-type'))
    if (t === QUESTION_TYPES.UPLOAD || t === 14) {
      renderUploadQuestionUI(q)
    }
  })
}

/**
 * 将 File 对象转换为 Blob
 * @param {File} file
 * @returns {Promise<Blob>}
 */
async function fileToBlob(file) {
  const arrayBuffer = await file.arrayBuffer()
  return new Blob([arrayBuffer], { type: file.type })
}

// ===== API：与父页面通信 =====
const API = {
  async uploadFiles(file, questionId) {
    if (!(file instanceof File)) {
      throw new TypeError(sbT('SurveyRuntime.Upload Invalid File', '上传的不是有效 File 对象'))
    }
    if (!questionId) {
      throw new Error(sbT('SurveyRuntime.QuestionId Required', 'questionId 不能为空'))
    }

    const requestId = `upload_${Date.now()}_${Math.random().toString(36).slice(2)}`
    return new Promise((resolve, reject) => {
      const handleResponse = event => {
        const data = event.data || event
        if (data.type === 'UPLOAD_FILE_RESPONSE' && data.requestId === requestId) {
          cleanup()
          if (data.data !== null) resolve(data.data)
          else reject(new Error(data.errorMsg || sbT('SurveyRuntime.Upload Failed', '文件上传失败')))
        }
      }
      const cleanup = () => {
        if (window.messagePort) window.messagePort.removeEventListener('message', handleResponse)
        else window.removeEventListener('message', handleResponse)
      }
      if (window.messagePort) window.messagePort.addEventListener('message', handleResponse)
      else window.addEventListener('message', handleResponse)

      setTimeout(() => {
        cleanup()
        reject(new Error(sbT('SurveyRuntime.Upload Timeout', '上传超时')))
      }, 30000)

      if (window.messagePort) {
        fileToBlob(file).then(blob => {
          window.messagePort.postMessage({
            type: 'UPLOAD_FILE_REQUEST',
            requestId,
            questionId,
            file: blob,
            fileName: file.name,
          })
        })
      } else {
        const payload = { type: 'UPLOAD_FILE_REQUEST', requestId, questionId, file, fileName: file.name }
        window.parent.postMessage(payload, '*')
      }
    })
  },

  async updateAnswers(answers, originSurveyAnswer, evalResult) {
    if (!(await QualityCheckBridge.beforeSubmit())) return
    const payload = {
      type: 'SUBMIT',
      answers,
      originSurveyAnswer: originSurveyAnswer || '',
    }
    if (evalResult != null && String(evalResult).trim()) {
      payload.evalResult = String(evalResult).trim()
    }
    if (window.messagePort) window.messagePort.postMessage(payload)
    else window.parent.postMessage(payload, '*')
  },

  /**
   * 无刷新落库：把答案持久化到后端，但不触发宿主隐藏 iframe / 跳转完成页。
   * 与 updateAnswers 的唯一区别是消息类型 'SUBMIT_NO_REDIRECT'，宿主收到后只落库、保持卷内停留。
   * 宿主通过 'SUBMIT_NO_REDIRECT_RESULT' 确认保存；2.5s 未收到回告返回失败，禁止据此开启新轮次。
   * @param {Array} answers
   * @param {string} originSurveyAnswer
   * @param {string} [evalResult] 评测结果展示字符串
   * @returns {Promise<{success:boolean, pending?:boolean, err?:string}>}
   */
  async persistAnswers(answers, originSurveyAnswer, evalResult) {
    if (!(await QualityCheckBridge.beforeSubmit())) {
      return { success: false, err: '请先完成平台必答检查' }
    }
    const payload = {
      type: 'SUBMIT_NO_REDIRECT',
      answers,
      originSurveyAnswer: originSurveyAnswer || '',
    }
    if (evalResult != null && String(evalResult).trim()) {
      payload.evalResult = String(evalResult).trim()
    }
    return new Promise(resolve => {
      var settled = false
      function cleanup() {
        if (window.messagePort) window.messagePort.removeEventListener('message', onMsg)
        window.removeEventListener('message', onMsg)
      }
      function onMsg(ev) {
        var d = ev && ev.data
        if (d && d.type === 'SUBMIT_NO_REDIRECT_RESULT') {
          if (settled) return
          settled = true
          cleanup()
          resolve({ success: !!d.success, err: d.err })
        }
      }
      if (window.messagePort) window.messagePort.addEventListener('message', onMsg)
      window.addEventListener('message', onMsg)
      if (window.messagePort) window.messagePort.postMessage(payload)
      else window.parent.postMessage(payload, '*')
      // 宿主未实现回告时的兜底：不阻塞评测结果页渲染
      setTimeout(function () {
        if (settled) return
        settled = true
        cleanup()
        resolve({ success: false, pending: true, err: 'save_ack_timeout' })
      }, 2500)
    })
  },

}

// ===== 生成答题快照 HTML =====
function buildAnswerSnapshotHtml() {
  const rootClone = document.documentElement.cloneNode(true)

  // 1. 固化表单状态
  const origControls = document.querySelectorAll('input, textarea, select')
  const cloneControls = rootClone.querySelectorAll('input, textarea, select')
  const len = Math.min(origControls.length, cloneControls.length)
  for (let i = 0; i < len; i++) {
    const orig = origControls[i],
      clone = cloneControls[i]
    const tag = (orig.tagName || '').toLowerCase()
    if (tag === 'input') {
      const type = (orig.getAttribute('type') || '').toLowerCase()
      if (type === 'checkbox' || type === 'radio') {
        if (orig.checked) clone.setAttribute('checked', 'checked')
        else clone.removeAttribute('checked')
      } else {
        clone.setAttribute('value', orig.value ?? '')
      }
      clone.setAttribute('disabled', 'disabled')
    } else if (tag === 'textarea') {
      clone.textContent = orig.value ?? ''
      clone.setAttribute('disabled', 'disabled')
    } else if (tag === 'select') {
      const origOpts = orig.options || []
      const cloneOpts = clone.options || []
      const n = Math.min(origOpts.length, cloneOpts.length)
      for (let j = 0; j < n; j++) {
        if (origOpts[j].selected) cloneOpts[j].setAttribute('selected', 'selected')
        else cloneOpts[j].removeAttribute('selected')
      }
      clone.setAttribute('disabled', 'disabled')
    }
  }

  // 2. 展开所有分页中的题目（分页通过 style.display 控制，需显式展开）
  rootClone.querySelectorAll('[data-question]').forEach(el => {
    el.style.display = ''
  })
  rootClone.querySelectorAll('[data-page-break]').forEach(el => {
    el.style.display = ''
  })

  // 3. 隐藏导航和进度条（通过 data-snapshot-exclude 标记，不再硬编码 ID/class）
  rootClone.querySelectorAll('[data-snapshot-exclude]').forEach(el => {
    el.style.display = 'none'
  })

  // 4. 移除所有脚本
  rootClone.querySelectorAll('script').forEach(el => el.remove())

  // 5. 标记快照模式
  const body = rootClone.querySelector('body')
  if (body) body.classList.add('snapshot-mode')

  return rootClone.outerHTML
}

// ===== 题型枚举映射（数字 -> 字符串）=====
const TYPE_ENUM_MAP = {
  [QUESTION_TYPES.RADIO]: 'RADIO',
  [QUESTION_TYPES.CHECKBOX]: 'CHECKBOX',
  [QUESTION_TYPES.TEXTAREA]: 'TEXTAREA',
  [QUESTION_TYPES.SCALE]: 'SCALE',
  [QUESTION_TYPES.UPLOAD]: 'UPLOAD',
  [QUESTION_TYPES.MATRIX_SCALE]: 'MATRIX_SCALE',
  [QUESTION_TYPES.GENERIC]: 'GENERIC',
}

/** @param {*} n */
function _isValidSubmitScore(n) {
  return typeof n === 'number' && !Number.isNaN(n)
}

/** @param {Array|undefined} options */
function _optionsNeedDomFix(options) {
  if (!Array.isArray(options) || options.length === 0) return true
  return options.some(opt => {
    if (!opt || typeof opt !== 'object') return true
    const hasLabel = opt.label != null && String(opt.label).trim() !== ''
    // 后端按 label 匹配选项，label 是必需字段：只要被选中的选项缺 label，
    // 就从 DOM 兜底重读（getOptionLabelText 取 [data-option] 纯文本）。
    // 兼容旧/自由模式内联事件只写了 value 没写 label 的存量 HTML——
    // 旧卷运行时加载的是本 bridge，无需改动其 HTML 即可在提交时自动补回 label。
    return !hasLabel && opt.selected === true
  })
}

/** @param {HTMLElement} item */
function _readRadioOptionsFromDom(item) {
  const selected =
    item.querySelector('[data-option].selected') ||
    item.querySelector('[data-option].active.selected') ||
    item.querySelector('[data-option].active')
  if (!selected) return []
  return [
    {
      label: getCanonicalOptionLabel(selected),
      value: selected.getAttribute('data-option-value') || getOptionLabelText(selected),
      selected: true,
    },
  ]
}

/** @param {HTMLElement} item */
function _readCheckboxOptionsFromDom(item) {
  return Array.from(item.querySelectorAll('[data-option].selected, [data-option].active.selected')).map(o => ({
    label: getCanonicalOptionLabel(o),
    value: o.getAttribute('data-option-value') || getOptionLabelText(o),
    selected: true,
  }))
}

/**
 * 提交前归一化手写 buildAnswers 的畸形结构（自由模式 LLM 自定义 JS 常见）
 * @param {Array<{data: object}>} rows
 * @returns {Array<{data: object}>}
 */
function sanitizeSubmitRows(rows) {
  if (!Array.isArray(rows)) return []
  return rows.map(row => {
    if (!row || !row.data || typeof row.data !== 'object') return row
    const d = { ...row.data }
    const uuid = d.questionUuid
    let item = null
    if (uuid && typeof uuid === 'string') {
      try {
        item = document.querySelector(`[data-question][data-question-uuid="${CSS.escape(uuid)}"]`)
      } catch (e) {
        item = document.querySelector(`[data-question][data-question-uuid="${uuid}"]`)
      }
    }
    const qtype = d.questionType

    if (qtype === 'SCALE') {
      let score = d.score
      if (!_isValidSubmitScore(score)) {
        if (item) {
          const fromDom = AnswerReader.scale(item)
          score = fromDom != null ? fromDom : null
        } else {
          score = null
        }
        if (score == null) score = 0
      }
      d.score = score
      if (d.scaleId === undefined) d.scaleId = null
    } else if (qtype === 'MATRIX_SCALE') {
      let answers = Array.isArray(d.matrixScaleAnswers) ? d.matrixScaleAnswers : []
      answers = answers
        .filter(r => r && typeof r === 'object' && r.rowTitle && _isValidSubmitScore(Number.parseFloat(r.score)))
        .map(r => ({ rowTitle: String(r.rowTitle), score: Number.parseFloat(r.score) }))
      if (answers.length === 0 && item) {
        const fromDom = AnswerReader.matrixScale(item)
        if (Array.isArray(fromDom) && fromDom.length > 0) {
          answers = fromDom
        }
      }
      d.matrixScaleAnswers = answers
      if (isDynamicMatrixQuestion(item)) {
        const activeRowTitles = Array.isArray(d.activeRowTitles)
          ? d.activeRowTitles.map(title => String(title || '').trim()).filter(Boolean)
          : readActiveMatrixRowTitles(item)
        d.activeRowTitles = Array.from(new Set(activeRowTitles))
      } else {
        delete d.activeRowTitles
      }
    } else if (qtype === 'RADIO') {
      if (_optionsNeedDomFix(d.options) && item) {
        const fixed = _readRadioOptionsFromDom(item)
        if (fixed.length) d.options = fixed
      }
    } else if (qtype === 'CHECKBOX') {
      if (_optionsNeedDomFix(d.options) && item) {
        const fixed = _readCheckboxOptionsFromDom(item)
        if (fixed.length) d.options = fixed
      }
    } else if (qtype === 'TEXTAREA') {
      d.value = typeof d.value === 'string' ? d.value : d.value != null ? String(d.value) : ''
      if (d.textId === undefined) d.textId = null
    } else if (qtype === 'UPLOAD') {
      let files = _normalizeSubmitUploadFileEntries(Array.isArray(d.files) ? d.files : [])
      if (_uploadSubmitFilesHaveBlob(files)) {
        const resolved = _resolveUploadFilesForSubmit(uuid, item)
        d.files = resolved.length > 0 ? resolved : files.filter(file => !_isBlobUploadUrl(file.url))
      } else {
        d.files = files
      }
    }

    return { data: d }
  })
}

/**
 * 按题型把答案缓存值转成正式答案数据体（SurveyAnswerBaseDto）。
 *
 * 最终提交（buildSubmitData）与样本过程校验（sampleProcessAnswerData）共用本函数，
 * 保证「过程校验上报的答案」与「最终提交的答案」结构完全一致，避免两处判定口径漂移。
 *
 * @param {string} questionUuid
 * @param {number} typeNum 题型数字码
 * @param {*} value 答案缓存值
 * @param {HTMLElement} item 题目根节点
 * @returns {Object} 答案数据体（不含内容时只带 questionUuid/questionType）
 */
function buildAnswerData(questionUuid, typeNum, value, item) {
  const data = {
    questionUuid,
    questionType: TYPE_ENUM_MAP[typeNum] || 'GENERIC',
  }

  if (typeNum === QUESTION_TYPES.RADIO) {
    if (value && value.optionValue) {
      // "其它"选项：value 为用户输入文本，optionValue 保持原值
      const optValue = value.otherText != null ? value.otherText : value.optionValue
      data.options = [{ label: value.schemaLabel || value.value || value.optionValue, value: optValue, selected: true }]
    } else if (value && value.value) {
      // fallback：optionValue 缺失时，用 value 兜底，确保数据不丢失
      data.options = [{ label: value.value, selected: true }]
    }
  } else if (typeNum === QUESTION_TYPES.CHECKBOX) {
    if (value && Array.isArray(value.optionValues)) {
      data.options = value.optionValues.map((optVal, idx) => {
        const label = (Array.isArray(value.value) ? value.value[idx] : null) || optVal
        const schemaLabel = Array.isArray(value.schemaLabels) ? value.schemaLabels[idx] : null
        const otherText = Array.isArray(value.otherTexts) ? value.otherTexts[idx] : null
        // "其它"选项：value 为用户输入文本（空字符串也要保留，不能 fallback 到 optVal）
        const optValue = otherText != null ? otherText : optVal
        return {
          label: schemaLabel || label,
          value: optValue,
          selected: true,
        }
      })
    }
  } else if (typeNum === QUESTION_TYPES.TEXTAREA) {
    data.value = typeof value === 'string' ? value : ''
    data.textId = null
  } else if (typeNum === QUESTION_TYPES.SCALE) {
    data.scaleId = null
    data.score = Number.parseFloat(value) || null
  } else if (typeNum === QUESTION_TYPES.MATRIX_SCALE) {
    if (Array.isArray(value) && value.length > 0) {
      data.matrixScaleAnswers = value.map(row => ({
        rowTitle: row.rowTitle || '',
        score: Number.isNaN(Number.parseFloat(row.score)) ? null : Number.parseFloat(row.score),
      }))
    }
    if (isDynamicMatrixQuestion(item)) {
      data.activeRowTitles = readActiveMatrixRowTitles(item)
    }
  } else if (typeNum === QUESTION_TYPES.UPLOAD) {
    if (Array.isArray(value) && value.length > 0) {
      data.files = value.map(file => {
        if (typeof file === 'string') {
          return { url: file, fileName: file.split('/').pop() || '' }
        }
        return {
          url: file.url || '',
          fileName: file.name || file.fileName || (file.url || '').split('/').pop() || '',
        }
      })
    }
  } else if (typeNum === QUESTION_TYPES.GENERIC) {
    data.genericId = null
    data.answerData = typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value || '{}')
  }

  return data
}

// ===== 构建提交数据 =====
function buildSubmitData() {
  const submitData = []
  SurveyAnswerState.answers.forEach(answer => {
    const item = document.querySelector(`[data-question][data-question-uuid="${answer.questionUuid}"]`)
    if (!item) return

    // 默认过滤逻辑隐藏题；仅允许 SurveyRuntime.setLogicAnswer 显式标记的派生答案提交。
    if (
      item.getAttribute('data-logic-visible') === 'false' &&
      item.getAttribute('data-logic-submit-answer') !== 'true'
    )
      return

    submitData.push({ data: buildAnswerData(answer.questionUuid, Number(answer.questionType), answer.value, item) })
  })
  return submitData
}

/** 从标准评测结果 DOM 兜底读取展示字符串 */
function scrapeEvalDisplayFromDom() {
  var root = document.getElementById('eval-result')
  if (!root) return null
  try {
    if (root.dataset && root.dataset.evalJson) {
      return String(root.dataset.evalJson).trim() || null
    }
  } catch (e) {}
  function txt(id) {
    var el = document.getElementById(id)
    return el ? (el.textContent || '').trim() : ''
  }
  var scoreEl = document.getElementById('eval-result-score')
  var scoreText = scoreEl ? (scoreEl.textContent || '').trim() : ''
  if (scoreText) {
    var m = scoreText.match(/-?\d+(?:\.\d+)?/)
    if (m) return m[0]
  }
  var title = txt('eval-result-title')
  return title || null
}

/** 解析评测结果展示字符串：opts.evalResult > __WJ_EVAL_RESULT__ > DOM 兜底 */
function resolveEvalDisplay(opts) {
  opts = opts || {}
  var v = opts.evalResult != null ? opts.evalResult : window.__WJ_EVAL_RESULT__
  if (v == null) v = scrapeEvalDisplayFromDom()
  if (v == null) return null
  var s = String(v).trim()
  return s || null
}

// ===== 暴露给 survey-ui.js 的全局 API =====
window.SurveyDataBridge = {
  /**
   * 上传文件
   * @param {File} file
   * @param {string} questionId
   * @returns {Promise<Object>}
   */
  uploadFile(file, questionId) {
    return API.uploadFiles(file, questionId)
  },

  /**
   * 提交前归一化答案行（调试用；submit 内部已自动调用）
   * @param {Array<{data: object}>} rows
   * @returns {Array<{data: object}>}
   */
  sanitizeSubmitRows(rows) {
    return sanitizeSubmitRows(rows)
  },

  /**
   * 提交答案
   * @param {Array} [answers] - 答案数组（可选，不传则自动收集）
   * @param {string} [originSurveyAnswer] - 快照 HTML（可选，不传则自动生成）
   */
  async submit(answers, originSurveyAnswer) {
    if (SurveyAnswerState.isSubmitting) return
    SurveyAnswerState.isSubmitting = true
    try {
      // 触发提交前事件（自定义题可在此补数）
      window.dispatchEvent(new CustomEvent('survey:before-submit'))
      await new Promise(r => setTimeout(r, 50))

      // 优先使用传入的答案（如 survey-ui.js 构建的数据），否则自动收集
      let submitData = Array.isArray(answers) && answers.length > 0 ? answers : buildSubmitData()
      submitData = sanitizeSubmitRows(submitData)
      let html = originSurveyAnswer
      if (!html) {
        window.dispatchEvent(new CustomEvent('survey:before-snapshot'))
        await new Promise(r => setTimeout(r, 50))
        html = buildAnswerSnapshotHtml()
      }
      await API.updateAnswers(submitData, html, resolveEvalDisplay({}))
    } catch (err) {
      Logger.error('提交失败:', err)
      throw err
    } finally {
      SurveyAnswerState.isSubmitting = false
    }
  },

  /**
   * 无刷新提交（评测类问卷专用）。
   *
   * 把当前答案持久化到后端，但**不会**让宿主隐藏 iframe 或跳转通用完成页——
   * 问卷脚本可以继续停留在卷内展示「评测结果页」。这是为了解决「展示评测结果时
   * 被迫绑定到提交事件、提交即被宿主跳走」的问题：评测请用本方法落库，再自行渲染结果，
   * 不要用 submit()/SurveyRuntime.submitSurvey() 去驱动结果展示。
   *
   * 与 submit() 的差异：
   *  - 发送 'SUBMIT_NO_REDIRECT'（而非 'SUBMIT'），宿主只落库、保持卷内停留；
   *  - 返回 Promise 而非 throw：永远 resolve，便于"落库后接着渲染结果"的链式写法；
   *  - 同一份答案可重复调用（幂等性由宿主/后端兜底），但建议只在"查看结果"时调一次。
   *
   * @param {Object} [opts]
   * @param {Array}  [opts.answers] 答案数组（不传则自动收集当前全部答案）
   * @param {string} [opts.originSurveyAnswer] 答题快照 HTML（不传则自动生成）
   * @param {string} [opts.evalResult] 评测结果展示字符串（不传则读 __WJ_EVAL_RESULT__ / 标准 DOM）
   * @param {boolean}[opts.snapshot=true] 是否生成答题快照（评测一般可设 false 省开销）
   * @returns {Promise<{success:boolean, pending?:boolean, err?:string}>}
   */
  /** Request host-owned new-round initialization. Success means accepted, not ready. */
  requestRestart() {
    if (SurveyAnswerState.restartPromise) return SurveyAnswerState.restartPromise
    if (SurveyAnswerState.isSubmitting || !SurveyAnswerState.persistedForRestart) {
      return Promise.resolve({ success: false, err: 'save_not_confirmed' })
    }
    const port = window.messagePort
    if (!port) return Promise.resolve({ success: false, err: 'host_channel_not_ready' })
    SurveyAnswerState.restartPromise = (async function () {
      try {
        if (typeof window.clearFreeAnswerDraft === 'function') await window.clearFreeAnswerDraft()
        if (window.SurveyRuntime && typeof window.SurveyRuntime.clearLocalDraft === 'function') {
          await window.SurveyRuntime.clearLocalDraft()
        }
        const requestId = 'restart-' + Date.now() + '-' + Math.random().toString(36).slice(2)
        return await new Promise(resolve => {
          let timer
          function finish(result) {
            clearTimeout(timer)
            port.removeEventListener('message', onMessage)
            resolve(result)
          }
          function onMessage(event) {
            const d = event.data
            if (d && d.type === 'RESTART_ANSWERING_RESULT' && d.requestId === requestId) {
              finish({ success: d.success === true, accepted: d.success === true, err: d.err })
            }
          }
          port.addEventListener('message', onMessage)
          timer = setTimeout(() => finish({ success: false, err: 'restart_ack_timeout' }), 5000)
          port.postMessage({ type: 'RESTART_ANSWERING', requestId })
        })
      } catch (error) {
        return { success: false, err: String(error && error.message || error) }
      }
    })().finally(() => { SurveyAnswerState.restartPromise = null })
    return SurveyAnswerState.restartPromise
  },

  async submitAndStay(opts) {
    opts = opts || {}
    if (SurveyAnswerState.isSubmitting) return { success: false, err: 'submitting' }
    SurveyAnswerState.isSubmitting = true
    try {
      // 自定义题提交前补数（与 submit 一致）
      window.dispatchEvent(new CustomEvent('survey:before-submit'))
      await new Promise(r => setTimeout(r, 50))

      let submitData = Array.isArray(opts.answers) && opts.answers.length > 0 ? opts.answers : buildSubmitData()
      submitData = sanitizeSubmitRows(submitData)

      let html = opts.originSurveyAnswer
      if (html == null && opts.snapshot !== false) {
        window.dispatchEvent(new CustomEvent('survey:before-snapshot'))
        await new Promise(r => setTimeout(r, 50))
        html = buildAnswerSnapshotHtml()
      }

      const ack = await API.persistAnswers(submitData, html || '', resolveEvalDisplay(opts))
      SurveyAnswerState.persistedForRestart = !!(ack && ack.success && !ack.pending)
      return ack || { success: false, err: 'missing_save_ack' }
    } catch (err) {
      Logger.error('无刷新提交失败:', err)
      return { success: false, err: String((err && err.message) || err) }
    } finally {
      SurveyAnswerState.isSubmitting = false
    }
  },

  /**
   * 更新答案（实时保存，非提交）
   * @param {Array} answers
   */
  updateAnswers(answers) {
    const payload = {
      type: 'SURVEY_ANSWER_DATA_UPDATE',
      data: { answers, timestamp: Date.now() },
    }
    if (window.messagePort) window.messagePort.postMessage(payload)
    else window.parent.postMessage(payload, '*')
  },

  /**
   * 获取当前所有答案（供 survey-ui.js 读取）
   * @returns {Array}
   */
  getAnswers() {
    return SurveyAnswerState.answers
  },

  /**
   * 获取本问卷的「可分享公开链接」（宿主通过 INIT_SHARE_URL 透传）。
   * 评测海报二维码、分享文案带链接用；宿主未透传时返回空串，调用方应优雅降级。
   * @returns {string}
   */
  getShareUrl() {
    return _surveyShareUrl || ''
  },

  /**
   * 已废弃：按题号获取答案。请改用 getAnswer(uuid) 配合 resolveUuidByIndex(index)。
   * @deprecated
   */
  getAnswerByIndex(indexNum) {
    console.warn(
      '[SurveyDataBridge] getAnswerByIndex(' +
        indexNum +
        ') 已废弃。请使用 resolveUuidByIndex(' +
        indexNum +
        ') 获取 UUID，再调用 getAnswer(uuid)。',
    )
    return null
  },

  /**
   * 获取指定题答案（统一返回格式，同时提供兼容字段）
   * @param {string} questionUuid
   * @returns {Object|null} { questionUuid, questionType, value, optionValue?, optionValues?, scaleValue?, matrixScores?, matrixScoreMap?, timestamp }
   */
  getAnswer(questionUuid) {
    // 支持 UUID 或 data-code 两种输入，LLM 经常混淆二者
    let resolvedUuid = questionUuid
    const hasUuid =
      SurveyAnswerState.answers.some(a => a.questionUuid === questionUuid) ||
      document.querySelector(`[data-question-uuid="${questionUuid}"]`)
    if (!hasUuid) {
      const byCode = document.querySelector(`[data-code="${questionUuid}"]`)
      if (byCode) resolvedUuid = byCode.getAttribute('data-question-uuid')
    }

    const cached = SurveyAnswerState.answers.find(a => a.questionUuid === resolvedUuid)
    if (!cached) {
      // 缓存未命中时 fallback 读 DOM
      const domAnswer = window.SurveyApp ? window.SurveyApp.getAnswer(resolvedUuid) : null
      if (!domAnswer) return null
      const result = {
        questionUuid,
        questionType: null,
        value: domAnswer.value,
        timestamp: Date.now(),
      }
      if (domAnswer.optionValue !== undefined) result.optionValue = domAnswer.optionValue
      if (domAnswer.optionValues !== undefined) result.optionValues = domAnswer.optionValues
      if (domAnswer.scaleValue !== undefined) result.scaleValue = domAnswer.scaleValue
      if (domAnswer.matrixScores !== undefined) result.matrixScores = domAnswer.matrixScores
      if (domAnswer.matrixScoreMap !== undefined) result.matrixScoreMap = domAnswer.matrixScoreMap
      return result
    }

    // 统一包装缓存答案，同时提供兼容字段
    const result = {
      questionUuid: cached.questionUuid,
      questionType: cached.questionType,
      value: cached.value,
      timestamp: cached.timestamp,
    }

    const type = Number(cached.questionType)
    if (type === QUESTION_TYPES.RADIO && cached.value && typeof cached.value === 'object') {
      result.optionValue = cached.value.optionValue
      result.value = cached.value.value
    }
    if (type === QUESTION_TYPES.CHECKBOX && cached.value && typeof cached.value === 'object') {
      result.optionValues = cached.value.optionValues
      result.value = cached.value.value
    }
    if (type === QUESTION_TYPES.SCALE && typeof cached.value === 'number') {
      result.scaleValue = cached.value
    }
    if (type === QUESTION_TYPES.MATRIX_SCALE && Array.isArray(cached.value)) {
      result.matrixScores = cached.value
      result.matrixScoreMap = Object.fromEntries(cached.value.map(r => [r.rowTitle, r.score]))
    }

    return result
  },

}

// ===== SurveyApp API（从 survey-ui.js 迁移到 runtime，避免 LLM 重写 survey-ui.js 时丢失基础设施） =====
window.SurveyApp = {
  _channelReady: false,

  /**
   * 读取指定题目的当前答案（直接读 DOM，与 SurveyDataBridge.getAnswer 读缓存互补）
   * @param {string} questionUuid
   * @returns {Object|null} { value, type }
   */
  getAnswer(questionUuid) {
    const q = document.querySelector(`[data-question-uuid="${questionUuid}"]`)
    if (!q) return null
    const type = Number(q.getAttribute('data-question-type'))

    // radio
    const radioChecked = q.querySelector('input[type="radio"]:checked')
    if (radioChecked) {
      const opt = radioChecked.closest('[data-option]')
      const optionValue = opt ? opt.getAttribute('data-option-value') : null
      const value = opt ? getOptionLabelText(opt) : radioChecked.value
      const isOther = opt ? opt.hasAttribute('data-option-other') : false
      const otherInput = isOther ? opt.querySelector('[data-other-input]') : null
      const otherText = otherInput ? otherInput.value.trim() : null
      return {
        optionValue,
        value,
        otherText,
        type: 'radio',
      }
    }

    // checkbox
    const cbChecked = q.querySelectorAll('input[type="checkbox"]:checked')
    if (cbChecked.length) {
      const optionValues = []
      const values = []
      const otherTexts = []
      cbChecked.forEach(c => {
        const opt = c.closest('[data-option]')
        const isOther = opt ? opt.hasAttribute('data-option-other') : false
        const otherInput = isOther ? opt.querySelector('[data-other-input]') : null
        optionValues.push(opt ? opt.getAttribute('data-option-value') : c.value)
        values.push(opt ? getOptionLabelText(opt) : c.value)
        otherTexts.push(otherInput ? otherInput.value.trim() : null)
      })
      return { optionValues, value: values, otherTexts, type: 'checkbox' }
    }

    // textarea / text input
    const textInput = q.querySelector('[data-input-type="text"]')
    if (textInput) {
      const val = textInput.value !== undefined ? textInput.value : textInput.textContent || ''
      return { value: val, type: 'text' }
    }

    // scale
    const scaleSel = q.querySelector(SEL_SCALE_ACTIVE)
    if (scaleSel) {
      const scaleValue = parseScaleValue(scaleSel)
      return { scaleValue, value: scaleValue, type: 'scale' }
    }

    // matrix-scale
    const matrixRows = q.querySelectorAll('[data-survey-role="matrix-group"] [data-survey-role="matrix-row"]')
    if (matrixRows.length) {
      const matrixScores = []
      const m = {}
      matrixRows.forEach(row => {
        const label = row.getAttribute('data-matrix-row-label') || row.textContent.trim()
        const sel = row.querySelector(SEL_MATRIX_ACTIVE)
        if (sel) {
          const score = parseScaleValue(sel)
          matrixScores.push({ rowTitle: label, score })
          m[label] = score
        }
      })
      return { matrixScores, matrixScoreMap: m, value: matrixScores, type: 'matrix-scale' }
    }

    // upload
    const fileInput = q.querySelector('input[type="file"]')
    if (fileInput) {
      const cached = SurveyAnswerState.answers.find(a => a.questionUuid === questionUuid)
      const cachedFiles = getUploadFilesFromValue(cached ? cached.value : [])
      if (cachedFiles.length > 0) {
        return {
          value: cachedFiles.map(file => file.url).join(','),
          files: cachedFiles,
          type: 'file',
        }
      }
      let datasetFiles = []
      if (fileInput.dataset.uploadFiles) {
        try {
          const parsed = JSON.parse(fileInput.dataset.uploadFiles)
          datasetFiles = getUploadFilesFromValue(Array.isArray(parsed) ? parsed : [])
        } catch (e) {}
      }
      return {
        value: fileInput.dataset.uploadUrl || '',
        files: datasetFiles,
        type: 'file',
        selectedFileNames: Array.from(fileInput.files || []).map(file => file.name),
      }
    }

    // generic (type=39)
    if (type === QUESTION_TYPES.GENERIC) {
      const customVal = q.dataset.customValue
      if (customVal) {
        try {
          return { value: JSON.parse(customVal), type: 'generic' }
        } catch (e) {
          return { value: customVal, type: 'generic' }
        }
      }
      return { value: null, type: 'generic' }
    }

    return null
  },

  /**
   * 设置题目可见性
   * @param {string} questionUuid
   * @param {boolean} visible
   */
  setVisibility(questionUuid, visible) {
    const q = document.querySelector(`[data-question-uuid="${questionUuid}"]`)
    if (!q) return
    q.style.display = visible ? '' : 'none'
    if (window._surveyPagination && typeof window._surveyPagination.refresh === 'function') {
      window._surveyPagination.refresh()
    }
  },

  /**
   * 注册答案变化回调
   * @param {Function} callback
   * @returns {Function} unsubscribe
   */
  onAnswerChange(callback) {
    function handler(e) {
      callback(e.detail)
    }
    document.addEventListener('surveyAnswerChanged', handler)
    return function () {
      document.removeEventListener('surveyAnswerChanged', handler)
    }
  },

  /**
   * 设置自定义值（供 saveAnswerLocal 回调 UI 更新）
   * @param {string} questionUuid
   * @param {*} value
   */
  setCustomValue(questionUuid, value) {
    const q = document.querySelector(`[data-question-uuid="${questionUuid}"]`)
    if (!q) {
      Logger.warn('SurveyApp.setCustomValue: question not found', questionUuid)
      return
    }
    q.dataset.customValue = typeof value === 'object' ? JSON.stringify(value) : String(value)
  },
}

/* Expose legacy-named globals for LLM compatibility */
window.getLogicAnswer = window.SurveyApp.getAnswer
window.setLogicQuestionVisibility = window.SurveyApp.setVisibility
window.onLogicAnswerChange = window.SurveyApp.onAnswerChange

// ===== 自定义题型处理器 =====
const GenericQuestionHandler = {
  init() {
    document.querySelectorAll('[data-survey-role="generic-container"]').forEach(wrapper => {
      const questionId = wrapper.closest('[data-question][data-question-uuid]')?.getAttribute('data-question-uuid')
      if (questionId) wrapper.setAttribute('data-question-uuid', questionId)
    })
  },

  saveAnswer(questionId, answers) {
    if (!answers || typeof answers !== 'object') {
      Logger.error('自定义题型答案格式错误：必须是对象类型', questionId, answers)
      return
    }
    // 允许空对象保存（非必填题允许空答案）
    const wrapper = document.querySelector(`[data-survey-role="generic-container"][data-question-uuid="${questionId}"]`)
    const scriptEl = wrapper?.querySelector('script[data-answer-keys]')
    const answerKeysStr = scriptEl?.getAttribute('data-answer-keys')
    if (!answerKeysStr || typeof answerKeysStr !== 'string' || !answerKeysStr.trim()) {
      Logger.error(
        '自定义题型 data-answer-keys 必填：答案须为 key-value 对象，且 key 必须与 data-answer-keys 中列出的键名一致',
        questionId,
      )
      return
    }
    const allowedKeys = answerKeysStr
      .split(',')
      .map(k => k.trim())
      .filter(k => k)
    const providedKeys = Object.keys(answers)
    // data-answer-keys 是允许的键名白名单，不要求所有键都必须提交（支持动态/部分表单）
    const invalidKeys = providedKeys.filter(k => !allowedKeys.includes(k))
    if (invalidKeys.length > 0) {
      Logger.error('自定义题型答案包含非法键:', questionId, '非法:', invalidKeys, '允许:', allowedKeys)
      return
    }
    saveAnswerLocal(questionId, QUESTION_TYPES.GENERIC, answers)
  },
}

// ===== 自定义题型提交入口（旧架构兼容）=====
window.submitGenericAnswer = function (questionId, answers) {
  if (!answers || typeof answers !== 'object') {
    Logger.error('自定义题型答案格式错误：必须是对象类型', questionId, answers)
    return
  }
  if (Object.keys(answers).length === 0) return

  // 如果 GenericQuestionHandler 还未初始化，延迟执行
  if (typeof GenericQuestionHandler === 'undefined') {
    Logger.warn('GenericQuestionHandler 未初始化，延迟提交答案', questionId)
    const maxRetries = 50
    let retryCount = 0
    const retrySubmit = () => {
      if (typeof GenericQuestionHandler !== 'undefined') {
        GenericQuestionHandler.saveAnswer(questionId, answers)
      } else if (retryCount < maxRetries) {
        retryCount++
        setTimeout(retrySubmit, 100)
      } else {
        Logger.error('无法提交自定义题型答案：GenericQuestionHandler 初始化超时', questionId, answers)
      }
    }
    setTimeout(retrySubmit, 100)
  } else {
    GenericQuestionHandler.saveAnswer(questionId, answers)
  }
}

/**
 * 文本归一化：去除首尾空白，将换行符替换为空格，防止布局异常。
 */
function normalizeCollectedText(text) {
  if (typeof text !== 'string') return ''
  return text.replace(/\r\n|\r|\n/g, ' ').trim()
}

/**
 * 读取选项元素的纯文本文案（替代已废弃的 data-option-label 属性）。
 * 先克隆节点并移除表单控件与装饰性节点（单选点 / 复选框 / 勾选图标 / 其它输入框），
 * 避免把 ✓、输入框内容等混入文案；兼容 .opt 与 .option-pill 两种 DOM 结构。
 * @param {Element|null} opt
 * @returns {string}
 */
function getOptionLabelText(opt) {
  if (!opt || typeof opt.cloneNode !== 'function') return ''
  const clone = opt.cloneNode(true)
  // 剥离表单控件与装饰性节点（单选圆点 / 复选框 / 勾选图标）。
  // 标准模板用空 .cb + CSS 伪元素；editor-inject 等旧 DOM 可能在 .ci 内嵌 ✓ 文本，须一并移除。
  clone.querySelectorAll('input, textarea, select, button').forEach(el => el.remove())
  clone.querySelectorAll('.cb, .rd, .ci').forEach(el => el.remove())
  return normalizeCollectedText(clone.textContent)
}

/**
 * 收集问卷级元数据（标题、描述），用于 refreshOriginSurvey 的 survey 字段。
 * 取数规则：只依赖 data-* 属性，与题目收集策略一致。
 */
function collectSurveyMeta() {
  const titleEl = document.querySelector('[data-title="survey"]')
  const descEl = document.querySelector('[data-desc="description"]')

  return {
    title: normalizeCollectedText(titleEl?.textContent),
    description: normalizeCollectedText(descEl?.textContent),
  }
}

/**
 * 收集当前 DOM 中的题目结构化数据，用于向后端 refreshOriginSurvey 提供完整题型数组。
 * 数据层职责归属 survey-bridge.js，editor-inject.js 仅调用 window.collectSurveyData()。
 * 取数规则：题目只依赖 data-* 属性；问卷标题/描述见 collectSurveyMeta()。
 */
function collectSurveyData() {
  const result = {
    survey: collectSurveyMeta(),
    radioQuestions: [],
    checkboxQuestions: [],
    textQuestions: [],
    uploadQuestions: [],
    scaleQuestions: [],
    matrixScaleQuestions: [],
    genericQuestions: [],
  }

  const isRequiredValue = value => value === 'true' || value === '1' || value === 'required'
  const uniqueElements = nodeList => Array.from(new Set(Array.from(nodeList)))
  const getMatrixHeaderColumns = q =>
    uniqueElements(
      q.querySelectorAll(
        '[data-survey-role="matrix-header"] [data-matrix-column], [data-survey-role="matrix-header"] .matrix-column, [data-survey-role="matrix-header"] .mc',
      ),
    ).filter(el => !el.classList.contains('matrix-corner'))
  const getMatrixFallbackColumns = q => {
    const firstRow = q.querySelector('[data-survey-role="matrix-group"] [data-survey-role="matrix-row"]')
    return firstRow ? uniqueElements(firstRow.querySelectorAll(SEL_MATRIX_OPT)) : []
  }

  document.querySelectorAll('[data-question]').forEach((q, index) => {
    const uuid = q.getAttribute('data-question-uuid') || ''
    const type = Number(q.getAttribute('data-question-type') || '0')
    const title = normalizeCollectedText(q.querySelector('[data-title]')?.textContent)
    const required = isRequiredValue(q.getAttribute('data-required')) ? 1 : 0

    const baseDto = {
      uuid,
      title: title || '',
      description: '',
      required,
      sort: index + 1,
    }

    switch (type) {
      case QUESTION_TYPES.RADIO: {
        const catalog = readQuestionItemCatalog(q, 'options')
        const options = catalog.length
          ? catalog.map((item, optIdx) => ({
              label: item.schemaLabel,
              value: item.schemaLabel,
              sort: optIdx + 1,
            }))
          : uniqueElements(q.querySelectorAll('[data-option]')).map((opt, optIdx) => {
              const label = getCanonicalOptionLabel(opt) || ''
              return { label, value: label, sort: optIdx + 1 }
            })
        result.radioQuestions.push({ ...baseDto, type: 'RADIO', options })
        break
      }
      case QUESTION_TYPES.CHECKBOX: {
        const catalog = readQuestionItemCatalog(q, 'options')
        const options = catalog.length
          ? catalog.map((item, optIdx) => ({
              label: item.schemaLabel,
              value: item.schemaLabel,
              sort: optIdx + 1,
            }))
          : uniqueElements(q.querySelectorAll('[data-option]')).map((opt, optIdx) => {
              const label = getCanonicalOptionLabel(opt) || ''
              return { label, value: label, sort: optIdx + 1 }
            })
        const minChoices = Number(q.getAttribute('data-min-choices') || 0)
        const maxChoices = Number(q.getAttribute('data-max-choices') || options.length || 100)
        result.checkboxQuestions.push({
          ...baseDto,
          type: 'CHECKBOX',
          options,
          maxChoices,
          minChoices,
        })
        break
      }
      case QUESTION_TYPES.TEXTAREA:
      case 3: {
        const textInput = q.querySelector('[data-input-type="text"]')
        result.textQuestions.push({
          ...baseDto,
          type: 'INPUT',
          placeholder: normalizeCollectedText(textInput?.getAttribute('placeholder')) || '',
          minLength: Number(q.getAttribute('data-min-length') || textInput?.dataset.minLength || 0),
          maxLength: Number(q.getAttribute('data-max-length') || textInput?.dataset.maxLength || 255),
          defaultValue: null,
        })
        break
      }
      case QUESTION_TYPES.SCALE: {
        const options = []
        uniqueElements(q.querySelectorAll(SEL_SCALE_OPT)).forEach((sc, scIdx) => {
          const scaleValue = normalizeCollectedText(sc.getAttribute('data-scale-value')) || String(scIdx + 1)
          // title 取刻度的可见纯文本（与 data-option-label 迁移同原则，不再读冗余的 data-scale-label）；
          // 显示文本即真相，仅文本为空时兜底分值字符串。score 单独取 data-scale-value。
          const scTitle = normalizeCollectedText(sc.textContent) || scaleValue
          options.push({
            title: scTitle,
            score: Number.isNaN(Number.parseFloat(scaleValue)) ? scIdx + 1 : Number.parseFloat(scaleValue),
            sort: scIdx + 1,
          })
        })
        result.scaleQuestions.push({ ...baseDto, type: 'SCALE', options })
        break
      }
      case 14:
      case QUESTION_TYPES.UPLOAD: {
        // 缺省/非法值与运行时 getUploadConstraints 对齐：缺省 99（不限制），避免“UI 允许 99 但快照上报 1”的错位
        const rawMaxFileCount = Number(q.getAttribute('data-max-file-count'))
        const maxFileCount = Number.isFinite(rawMaxFileCount) && rawMaxFileCount > 0 ? rawMaxFileCount : 99
        const maxFileSize = Number(q.getAttribute('data-max-file-size') || 10240)
        const fileTypesStr = q.getAttribute('data-file-types') || ''
        const fileTypes = fileTypesStr
          ? fileTypesStr
              .split(',')
              .map(t => t.trim())
              .filter(Boolean)
          : [
              'jpg',
              'jpeg',
              'gif',
              'png',
              'bmp',
              'zip',
              'rar',
              'mp3',
              'mp4',
              'mov',
              'doc',
              'docx',
              'xls',
              'xlsx',
              'csv',
              'ppt',
              'pptx',
              'pdf',
            ]
        result.uploadQuestions.push({
          ...baseDto,
          type: 'UPLOAD',
          maxFileCount,
          maxFileSize,
          fileTypes,
        })
        break
      }
      case QUESTION_TYPES.MATRIX_SCALE: {
        let rows = []
        const columns = []
        const catalog = readQuestionItemCatalog(q, 'matrixRows')
        if (catalog.length) {
          rows = catalog.map((item, rowIdx) => ({
            rowTitle: item.schemaLabel,
            sort: rowIdx + 1,
          }))
        } else {
          q.querySelectorAll('[data-survey-role="matrix-group"] [data-survey-role="matrix-row"]').forEach(
            (row, rowIdx) => {
              const rowLabel =
                normalizeCollectedText(row.getAttribute('data-matrix-row-label')) ||
                normalizeCollectedText(row.getAttribute('data-matrix-row')) ||
                ''
              rows.push({ rowTitle: rowLabel, sort: rowIdx + 1 })
            },
          )
        }
        const matrixColumns = getMatrixHeaderColumns(q)
        const columnEls = matrixColumns.length ? matrixColumns : getMatrixFallbackColumns(q)
        if (columnEls.length) {
          columnEls.forEach((col, colIdx) => {
            const scaleValue = normalizeCollectedText(col.getAttribute('data-scale-value')) || String(colIdx + 1)
            // 列 title 优先取统一列头；旧 DOM 回退第一行刻度格。score 单独取 data-scale-value。
            const colTitle = normalizeCollectedText(col.textContent) || scaleValue
            columns.push({
              columnTitle: colTitle,
              score: Number.isNaN(Number.parseFloat(scaleValue)) ? colIdx + 1 : Number.parseFloat(scaleValue),
              sort: colIdx + 1,
            })
          })
        }
        const matrixQuestion = {
          ...baseDto,
          type: 'MATRIX_SCALE',
          rows,
          columns,
        }
        if (isDynamicMatrixQuestion(q)) matrixQuestion.dynamicRows = true
        result.matrixScaleQuestions.push(matrixQuestion)
        break
      }
      case QUESTION_TYPES.GENERIC: {
        result.genericQuestions.push({ ...baseDto, type: 'GENERIC' })
        break
      }
    }
  })

  return result
}

// ===== 初始化 =====
const MATRIX_BRIDGE_LOG_PREFIX = '[MatrixEditBridge]'
const MATRIX_ROW_TEMPLATE_SELECTOR = 'template[data-survey-role="matrix-row-template"]'
const MATRIX_ROW_SELECTOR = '[data-survey-role="matrix-row"]'
const MATRIX_GROUP_SELECTOR = '[data-survey-role="matrix-group"]'
const MATRIX_EDIT_STYLE_ID = 'survey-bridge-dynamic-matrix-edit-style'

let dynamicMatrixRowsRestoredForEditor = false
let dynamicMatrixTemplateObserver = null
let dynamicMatrixTemplateFinalized = false
const maxDynamicMatrixRowSnapshots = new WeakMap()

function getDynamicMatrixQuestions() {
  return Array.prototype.slice.call(
    document.querySelectorAll('[data-question][data-dynamic-rows="true"]'),
  )
}

function getMatrixGroup(question) {
  return question ? question.querySelector(MATRIX_GROUP_SELECTOR) : null
}

function getMatrixRows(question) {
  const group = getMatrixGroup(question)
  return group ? Array.prototype.slice.call(group.querySelectorAll(MATRIX_ROW_SELECTOR)) : []
}

function getMatrixRowsContainer(question) {
  const group = getMatrixGroup(question)
  if (!group) return null

  const liveRow = group.querySelector(MATRIX_ROW_SELECTOR)
  if (liveRow && liveRow.parentElement) return liveRow.parentElement

  return (
    group.querySelector('[data-survey-role="matrix-body"]') ||
    group.querySelector('[data-survey-role="matrix-scroll"] > .matrix-body') ||
    group.querySelector('.matrix-body') ||
    group.querySelector('.matrix-body-scroll') ||
    group
  )
}

function getMatrixRowTemplate(question) {
  return question ? question.querySelector(MATRIX_ROW_TEMPLATE_SELECTOR) : null
}

/**
 * 用当前真实 DOM 中的全部动态矩阵行刷新唯一模板。
 *
 * 解析期可能分多次观察到 1、2、...、N 行；同一行元素也可能先出现、后补子节点。
 * 因此行数相同时还要比较 outerHTML 结构，确保最后一行解析完整后才停止刷新。
 * survey-ui.js 随后按 exposure 删行时，模板已经不受 document 查询影响。
 */
function captureFullDynamicMatrixRows() {
  getDynamicMatrixQuestions().forEach(function (question) {
    try {
      const uuid = question.getAttribute('data-question-uuid') || '(unknown)'
      const liveRows = getMatrixRows(question)
      if (liveRows.length === 0) return

      const previousSnapshot = maxDynamicMatrixRowSnapshots.get(question)
      if (previousSnapshot && liveRows.length < previousSnapshot.count) return

      const signature = liveRows.map(function (row) {
        return row.outerHTML
      }).join('\u0000')
      if (
        previousSnapshot &&
        liveRows.length === previousSnapshot.count &&
        signature === previousSnapshot.signature
      ) {
        return
      }

      const group = getMatrixGroup(question)
      if (!group) {
        Logger.warn(MATRIX_BRIDGE_LOG_PREFIX, 'snapshot-skipped', 'uuid=' + uuid, 'missing matrix group')
        return
      }

      const templates = Array.prototype.slice.call(
        question.querySelectorAll(MATRIX_ROW_TEMPLATE_SELECTOR),
      )
      const template = templates.shift() || document.createElement('template')
      templates.forEach(function (duplicate) {
        duplicate.remove()
      })

      while (template.content.firstChild) template.content.removeChild(template.content.firstChild)
      liveRows.forEach(function (row) {
        template.content.appendChild(row.cloneNode(true))
      })

      template.setAttribute('data-survey-role', 'matrix-row-template')
      template.setAttribute('data-bridge-full-matrix-snapshot', 'true')
      if (!template.parentNode) group.appendChild(template)

      maxDynamicMatrixRowSnapshots.set(question, {
        count: liveRows.length,
        signature: signature,
      })
      const templateRows = template.content.querySelectorAll(MATRIX_ROW_SELECTOR).length
      Logger.log(
        MATRIX_BRIDGE_LOG_PREFIX,
        'snapshot',
        'uuid=' + uuid,
        'liveRows=' + liveRows.length,
        'templateRows=' + templateRows,
      )
    } catch (e) {
      Logger.warn(
        MATRIX_BRIDGE_LOG_PREFIX,
        'snapshot-failed',
        'uuid=' + (question.getAttribute('data-question-uuid') || '(unknown)'),
        e && e.message,
      )
    }
  })
}

function logMissingDynamicMatrixSnapshots() {
  getDynamicMatrixQuestions().forEach(function (question) {
    const liveRows = getMatrixRows(question).length
    const template = getMatrixRowTemplate(question)
    const templateRows = template
      ? template.content.querySelectorAll(MATRIX_ROW_SELECTOR).length
      : 0
    if (liveRows > 0 || templateRows > 0) return
    Logger.warn(
      MATRIX_BRIDGE_LOG_PREFIX,
      'snapshot-missing',
      'uuid=' + (question.getAttribute('data-question-uuid') || '(unknown)'),
      'liveRows=0',
      'templateRows=0',
    )
  })
}

function finalizeDynamicMatrixRowSnapshots() {
  if (dynamicMatrixTemplateFinalized) return
  dynamicMatrixTemplateFinalized = true
  captureFullDynamicMatrixRows()
  logMissingDynamicMatrixSnapshots()
  if (dynamicMatrixTemplateObserver) {
    dynamicMatrixTemplateObserver.disconnect()
    dynamicMatrixTemplateObserver = null
  }
}

/**
 * 在 survey-ui.js 执行前捕获全部动态矩阵行。
 *
 * bridge 在 <head> 中同步执行时 body 尚未解析；MutationObserver 会在解析过程中持续看到
 * 新插入的真实行，并记录行数增长后的最新完整集合。document 进入 interactive 后立即做
 * 最后一次快照并断开，不再监听编辑过程。
 */
function watchDynamicMatrixRowSnapshots() {
  if (typeof MutationObserver !== 'function') return
  dynamicMatrixTemplateObserver = new MutationObserver(function () {
    captureFullDynamicMatrixRows()
    if (document.readyState !== 'loading') finalizeDynamicMatrixRowSnapshots()
  })
  dynamicMatrixTemplateObserver.observe(document.documentElement || document, {
    childList: true,
    subtree: true,
  })

  document.addEventListener(
    'readystatechange',
    function () {
      if (document.readyState !== 'loading') finalizeDynamicMatrixRowSnapshots()
    },
    { once: true },
  )

  // 异常兜底：正常情况下 interactive 阶段已经断开
  setTimeout(finalizeDynamicMatrixRowSnapshots, 5000)
}

/**
 * 收到 injectEditor 后，在 editor-inject.js 扫描 DOM 之前恢复全部动态矩阵行。
 * 同一 document 内重复收到 injectEditor 时不覆盖用户正在编辑的行。
 */
function restoreFullDynamicMatrixRowsForEditor() {
  if (dynamicMatrixRowsRestoredForEditor) return
  dynamicMatrixRowsRestoredForEditor = true

  getDynamicMatrixQuestions().forEach(function (question) {
    const uuid = question.getAttribute('data-question-uuid') || '(unknown)'
    try {
      const template = getMatrixRowTemplate(question)
      if (!template) {
        Logger.warn(
          MATRIX_BRIDGE_LOG_PREFIX,
          'MATRIX_FULL_TEMPLATE_MISSING',
          'uuid=' + uuid,
        )
        return
      }

      const templateRows = Array.prototype.slice.call(
        template.content.querySelectorAll(MATRIX_ROW_SELECTOR),
      )
      if (templateRows.length === 0) {
        Logger.warn(
          MATRIX_BRIDGE_LOG_PREFIX,
          'MATRIX_FULL_TEMPLATE_MISSING',
          'uuid=' + uuid,
          'templateRows=0',
        )
        return
      }

      const container = getMatrixRowsContainer(question)
      if (!container) {
        Logger.warn(MATRIX_BRIDGE_LOG_PREFIX, 'restore-skipped', 'uuid=' + uuid, 'missing matrix group')
        return
      }

      const beforeRows = getMatrixRows(question).length
      getMatrixRows(question).forEach(function (row) {
        row.remove()
      })

      const fragment = document.createDocumentFragment()
      templateRows.forEach(function (row) {
        fragment.appendChild(row.cloneNode(true))
      })

      if (template.parentNode === container) {
        container.insertBefore(fragment, template)
      } else {
        container.appendChild(fragment)
      }

      Logger.log(
        MATRIX_BRIDGE_LOG_PREFIX,
        'restore',
        'uuid=' + uuid,
        'beforeRows=' + beforeRows,
        'templateRows=' + templateRows.length,
        'afterRows=' + getMatrixRows(question).length,
      )
    } catch (e) {
      Logger.warn(MATRIX_BRIDGE_LOG_PREFIX, 'restore-failed', 'uuid=' + uuid, e && e.message)
    }
  })
}

function installDynamicMatrixEditorVisibilityStyle() {
  if (document.getElementById(MATRIX_EDIT_STYLE_ID)) return
  const style = document.createElement('style')
  style.id = MATRIX_EDIT_STYLE_ID
  style.setAttribute('data-survey-injected', 'true')
  style.textContent =
    'body.wj-edit-mode [data-question][data-dynamic-rows="true"] { display: block !important; }'
  ;(document.head || document.documentElement).appendChild(style)
}

function init() {
  watchDynamicMatrixRowSnapshots()
  const run = () => {
    captureFullDynamicMatrixRows()
    finalizeDynamicMatrixRowSnapshots()
    autoBindQuestions()
    GenericQuestionHandler.init()
    Logger.log('survey-core auto-bind initialized')
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run)
  } else {
    run()
  }
}
init()

// 暴露 collectSurveyData 供 editor-inject.js 调用
window.collectSurveyData = collectSurveyData

// 暴露 saveAnswerLocal 供 survey-ui.js（上传题删除按钮等 UI 交互使用）
window.saveAnswerLocal = saveAnswerLocal

// 暴露上传题 UI / 删除接口，方便外部调用
window.removeUploadFile = removeUploadFile
window.renderUploadQuestionUI = renderUploadQuestionUI

console.log('[survey-core] data bridge loaded, version=20261109-1')

// ===== 组件加载器（原 survey-runtime.js）=====
// ===== 宿主页随机质量检查题 =====
// 题库、正确答案、次数与判定均留在服务端；本文件只负责按问卷 DOM 结构注入质检题并转发交互。
const QualityCheckBridge = (function () {
  const NAV_SELECTOR = [
    '[data-nav-action="next"]',
    '[data-nav-action="submit"]',
    '.btn-next',
    '.btn-submit',
    '.btn-nav',
    '#g9',
    'button[type="submit"]',
  ].join(',')

  const state = {
    active: false,
    submissionResolve: null,
    gate: null,
    view: 'idle',
    submitting: false,
    answerPending: false,
    pendingNavigation: null,
    pendingForm: null,
    questions: [],
    shownQuestionIds: null,
    progressUnbind: null,
    progressTimer: null,
    question: null,
    insertAfterQuestionIndex: 0,
    preloaded: false,
    host: null,
    anchor: null,
    visibilityObserver: null,
    watchdog: null,
    selected: '',
    numberSnapshots: [],
    displayNumber: 0,
    audio: null,
    audioUrls: [],
    audioIndex: 0,
    audioLoading: false,
    playButton: null,
    playHint: null,
    description: null,
    renderTimer: null,
    invisibleChecks: 0,
  }

  function send(data) {
    try {
      if (window.messagePort) window.messagePort.postMessage(data)
      else window.parent.postMessage(data, '*')
    } catch (err) {
      Logger.error('质量检查消息发送失败', err)
    }
  }

  function isVisibleElement(element) {
    if (!element) return false
    const style = window.getComputedStyle(element)
    const rect = element.getBoundingClientRect()
    return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0
  }

  function answeredQuestionProgress() {
    const answers = Array.isArray(SurveyAnswerState.answers) ? SurveyAnswerState.answers : []
    return answers.reduce(function (maxIndex, answer) {
      const uuid = answer && answer.questionUuid
      if (!uuid) return maxIndex
      let item = null
      try {
        item = document.querySelector('[data-question-uuid="' + CSS.escape(uuid) + '"]')
      } catch (err) {
        item = document.querySelector('[data-question-uuid="' + uuid + '"]')
      }
      const index = Number(item && item.getAttribute('data-question-index'))
      return Number.isFinite(index) ? Math.max(maxIndex, index) : maxIndex
    }, 0)
  }

  function currentQuestionAnchor(insertAfterQuestionIndex) {
    const questions = Array.from(document.querySelectorAll('[data-question][data-question-index]'))
    if (Number(insertAfterQuestionIndex) > 0) {
      return questions.find(function (question) {
        return Number(question.getAttribute('data-question-index')) === Number(insertAfterQuestionIndex)
      }) || questions.filter(isVisibleElement).pop() || document.querySelector('[data-survey-role="survey"]') || document.body
    }
    const visibleQuestions = questions.filter(isVisibleElement)
    if (visibleQuestions.length === 0) return null
    return visibleQuestions[visibleQuestions.length - 1]
  }

  function insertHost(host, anchor) {
    if (anchor && anchor.parentNode) {
      anchor.parentNode.insertBefore(host, anchor.nextSibling)
      return true
    }
    const container = document.querySelector('[data-survey-role="survey"]')
    if (!container) return false
    const nav = container.querySelector(
      '[data-survey-role="navigation"],.nv,.survey-navigation,[data-survey-navigation]',
    )
    if (nav && nav.parentNode === container) container.insertBefore(host, nav)
    else container.appendChild(host)
    return true
  }

  function createHost() {
    const anchor = currentQuestionAnchor(state.insertAfterQuestionIndex)
    if (!anchor) return false
    const host = document.createElement('div')
    host.className = anchor.className || 'm2 question-item answer-question-item'
    host.classList.add('wj-inline-question')
    const page = anchor.getAttribute('data-page')
    if (page != null) host.setAttribute('data-page', page)
    if (!insertHost(host, anchor)) return false
    state.host = host
    state.anchor = anchor
    adoptDesignTokens(host, anchor)
    renumberQuestions(anchor)
    observeAnchorVisibility()
    return true
  }

  function syncHostVisibility() {
    if (!state.preloaded || !state.host || !state.anchor) return
    if (isVisibleElement(state.anchor)) state.host.style.removeProperty('display')
    else state.host.style.display = 'none'
  }

  function observeAnchorVisibility() {
    if (!state.preloaded || !state.anchor || typeof MutationObserver === 'undefined') return
    syncHostVisibility()
    state.visibilityObserver = new MutationObserver(syncHostVisibility)
    let node = state.anchor
    while (node) {
      state.visibilityObserver.observe(node, {
        attributes: true,
        attributeFilter: ['class', 'style', 'hidden', 'aria-hidden'],
      })
      if (node === document.body) break
      node = node.parentElement
    }
  }

  function adoptDesignTokens(host, anchor) {
    const option = anchor.querySelector('.option-pill,[data-option]') || document.querySelector('.option-pill,[data-option]')
    const navigation = document.querySelector(NAV_SELECTOR)
    const optionStyle = option && window.getComputedStyle(option)
    const navigationStyle = navigation && window.getComputedStyle(navigation)
    const questionStyle = window.getComputedStyle(anchor)
    if (optionStyle) {
      host.style.setProperty('--wj-control-bg', optionStyle.backgroundColor)
      host.style.setProperty('--wj-control-border', optionStyle.borderColor)
      host.style.setProperty('--wj-control-radius', optionStyle.borderRadius)
      host.style.setProperty('--wj-control-color', optionStyle.color)
    }
    if (navigationStyle) {
      host.style.setProperty('--wj-action-bg', navigationStyle.backgroundColor)
      host.style.setProperty('--wj-action-color', navigationStyle.color)
      host.style.setProperty('--wj-action-radius', navigationStyle.borderRadius)
    }
    host.style.setProperty('--wj-question-color', questionStyle.color)
  }

  function styleText() {
    return `
      .wj-inline-question,.wj-inline-question *{box-sizing:border-box}
      .wj-inline-question .wj-quality-body{display:flex;flex-direction:column;gap:12px}
      .wj-inline-question .wj-audio-player{display:flex;align-items:center;gap:15px;padding:14px 16px;border:0;border-radius:12px;background:rgba(42,40,61,.055);color:var(--wj-control-color,var(--wj-question-color,inherit))}
      .wj-inline-question .wj-play{flex:none;width:30px;height:30px;padding:0;border:0;border-radius:50%;cursor:pointer;background:var(--wj-action-bg,var(--survey-btn-bg,var(--brand-btnDefaultBg,#18181b)));color:var(--wj-action-color,#fff);display:grid;place-items:center;box-shadow:0 3px 9px rgba(20,20,22,.18)}
      .wj-inline-question .wj-play svg{width:13px;height:13px;display:none}.wj-inline-question .wj-play .wj-icon-play{display:block;margin-left:1px}
      .wj-inline-question .wj-audio-player.wj-playing .wj-icon-play{display:none}.wj-inline-question .wj-audio-player.wj-playing .wj-icon-pause{display:block}
      .wj-inline-question .wj-audio-main{flex:1;min-width:0}.wj-inline-question .wj-segments{display:flex;gap:12px}
      .wj-inline-question .wj-segment{flex:1;display:flex;flex-direction:column;gap:7px}.wj-inline-question .wj-segment-label{text-align:center;font-size:11.5px;font-weight:600;color:var(--brand-hover,#a9a9ae)}
      .wj-inline-question .wj-segment.wj-active .wj-segment-label,.wj-inline-question .wj-segment.wj-done .wj-segment-label{color:var(--brand-selectedColor,var(--wj-question-color,#18181b))}
      .wj-inline-question .wj-track{height:4px;border-radius:999px;background:var(--wj-control-border,var(--brand-border,#ececee));overflow:hidden}.wj-inline-question .wj-fill{height:100%;width:0;background:var(--brand-selectedColor,var(--wj-action-bg,#1c1c1f));border-radius:999px;transition:width .12s linear}
      .wj-inline-question .wj-time{flex:none;font-size:12.5px;color:var(--brand-hover,#8a8a8f);font-variant-numeric:tabular-nums;white-space:nowrap}
      .wj-inline-question .wj-play-hint{margin:12px 2px 14px;font-size:13px;color:var(--brand-hover,#8a8a8f);min-height:18px}.wj-inline-question .wj-play-hint b{color:var(--brand-selectedColor,var(--wj-question-color,#18181b))}
      .wj-inline-question .wj-quality-options input[type=radio]{position:absolute;opacity:0;pointer-events:none}
      .wj-inline-question .wj-quality-options{display:grid;width:100%;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.wj-inline-question .wj-quality-options .opt{width:100%;min-width:0}
      .wj-inline-question .wj-quality-options .opt:hover{border-color:var(--brand-hover,#838390);box-shadow:0 4px 8px rgba(0,0,0,.10);transform:scale(1.01)}
      .wj-inline-question .wj-emoji-text{flex:1;font-size:20px;letter-spacing:5px;text-align:center;line-height:1rem}
      @media(max-width:1100px){.wj-inline-question .wj-quality-options{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media(max-width:640px){.wj-inline-question .wj-audio-player{gap:10px;padding:13px 12px}.wj-inline-question .wj-segments{gap:6px}.wj-inline-question .wj-time{font-size:11px}.wj-inline-question .wj-quality-options{grid-template-columns:minmax(0,1fr);gap:8px}.wj-inline-question .wj-emoji-option .fx1{font-size:20px;letter-spacing:4px;line-height:1rem}}
    `
  }

  function text(tag, className, value) {
    const node = document.createElement(tag)
    node.className = className
    node.textContent = value || ''
    return node
  }

  function renumberQuestions(anchor) {
    const anchorIndex = Number(anchor.getAttribute('data-question-index')) || answeredQuestionProgress()
    state.displayNumber = anchorIndex + 1
    state.numberSnapshots = []
    document.querySelectorAll('[data-question][data-question-index]').forEach(function (question) {
      const index = Number(question.getAttribute('data-question-index'))
      const number = question.querySelector('[data-q-number]')
      if (!number || !Number.isFinite(index) || index <= anchorIndex) return
      state.numberSnapshots.push({ element: number, text: number.textContent })
      const width = Math.max(2, String(number.textContent || '').trim().length)
      number.textContent = String(index + 1).padStart(width, '0')
    })
  }

  function restoreQuestionNumbers() {
    state.numberSnapshots.forEach(function (item) {
      if (item.element && item.element.isConnected) item.element.textContent = item.text
    })
    state.numberSnapshots = []
  }

  function baseQuestion(prompt) {
    const style = document.createElement('style')
    style.textContent = styleText()
    const heading = text('div', 'qh', '')
    const required = text('span', 'req', '*')
    const number = text('span', 'qn', String(state.displayNumber || '').padStart(2, '0'))
    number.setAttribute('data-q-number', '')
    const titleText = text('span', 'qi', prompt)
    titleText.setAttribute('data-title', '')
    const description = text('div', 'qd wj-play-hint', '')
    description.style.display = 'none'
    heading.append(required, number, titleText, description)
    const body = text('div', 'wj-quality-body', '')
    state.host.replaceChildren(style, heading, body)
    state.description = description
    return body
  }

  function svgIcon(className, pathValue) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('class', className)
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('fill', 'currentColor')
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    path.setAttribute('d', pathValue)
    svg.appendChild(path)
    return svg
  }

  function formatTime(seconds) {
    const value = Math.max(0, seconds || 0)
    return Math.floor(value / 60) + ':' + String(Math.floor(value % 60)).padStart(2, '0')
  }

  function renderAudio(body, question) {
    const urls = Array.isArray(question.audioUrls) ? question.audioUrls.filter(Boolean) : []
    if (urls.length === 0) {
      send({ type: 'QUALITY_CHECK_RENDER_FAILED', questionId: question.questionId })
      return
    }
    state.audioUrls = urls
    state.audioIndex = 0
    const player = text('div', 'wj-audio-player', '')
    const playButton = text('button', 'wj-play', '')
    playButton.type = 'button'
    playButton.setAttribute('aria-label', '播放录音')
    playButton.append(
      svgIcon('wj-icon-play', 'M8 5v14l11-7z'),
      svgIcon('wj-icon-pause', 'M7 5h4v14H7zM13 5h4v14h-4z'),
    )
    const main = text('div', 'wj-audio-main', '')
    const segmentBar = text('div', 'wj-segments', '')
    urls.forEach(function (_, index) {
      const cell = text('div', 'wj-segment', '')
      const track = text('div', 'wj-track', '')
      track.appendChild(text('div', 'wj-fill', ''))
      cell.append(text('div', 'wj-segment-label', '第' + (index + 1) + '段'), track)
      segmentBar.appendChild(cell)
    })
    main.appendChild(segmentBar)
    const time = text('span', 'wj-time', '0:00')
    const audio = document.createElement('audio')
    audio.preload = 'none'
    player.append(playButton, main, time, audio)
    const hint = state.description || text('div', 'qd wj-play-hint', '')
    hint.style.display = ''
    hint.append(document.createTextNode('点击播放，按顺序听 '), text('b', '', String(urls.length)), document.createTextNode(' 段叫声'))
    const cells = function () { return segmentBar.querySelectorAll('.wj-segment') }
    const paint = function (index, fraction) {
      cells().forEach(function (cell, cellIndex) {
        cell.classList.toggle('wj-active', cellIndex === index)
        cell.classList.toggle('wj-done', cellIndex < index)
        const fill = cell.querySelector('.wj-fill')
        if (cellIndex < index) {
          fill.style.width = '100%'
        } else if (cellIndex === index && Number.isFinite(fraction)) {
          fill.style.width = (fraction * 100).toFixed(1) + '%'
        } else {
          fill.style.width = '0%'
        }
      })
    }
    const showAudioError = function () {
      state.audioLoading = false
      playButton.disabled = false
      hint.textContent = '音频加载失败，请点击重试'
      showRequiredToast('音频加载失败，请重试')
    }
    const playSegment = function (index) {
      if (index >= urls.length) {
        player.classList.remove('wj-playing')
        cells().forEach(function (cell) {
          cell.classList.remove('wj-active')
          cell.classList.add('wj-done')
          cell.querySelector('.wj-fill').style.width = '100%'
        })
        hint.textContent = '播放完毕，可点按钮重听'
        return
      }
      state.audioIndex = index
      state.audioLoading = true
      playButton.disabled = true
      hint.textContent = '正在加载第 ' + (index + 1) + ' 段…'
      audio.setAttribute('src', urls[index])
      audio.load()
      paint(index, 0)
      audio.play().catch(function () {
        // 加载失败由 error 事件统一提示；这里忽略 AbortError / NotAllowedError 等非加载错误
      })
    }
    playButton.addEventListener('click', function () {
      if (!audio.getAttribute('src')) {
        playSegment(0)
        return
      }
      if (audio.error) {
        playSegment(state.audioIndex)
        return
      }
      if (audio.paused) {
        if (audio.ended || audio.currentTime >= (audio.duration || 1) - 0.05) {
          audio.currentTime = 0
          playSegment(0)
        } else {
          audio.play().catch(function () {})
        }
      } else {
        audio.pause()
      }
    })
    audio.addEventListener('play', function () { player.classList.add('wj-playing') })
    audio.addEventListener('pause', function () { player.classList.remove('wj-playing') })
    audio.addEventListener('loadedmetadata', function () {
      state.audioLoading = false
      playButton.disabled = false
      hint.textContent = '正在播放第 ' + (state.audioIndex + 1) + ' / ' + urls.length + ' 段'
    })
    audio.addEventListener('timeupdate', function () {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        time.textContent = formatTime(audio.currentTime) + ' / ' + formatTime(audio.duration)
        const fraction = Math.max(0, Math.min(1, audio.currentTime / audio.duration))
        paint(state.audioIndex, fraction)
      }
    })
    audio.addEventListener('ended', function () {
      paint(state.audioIndex, 1)
      playSegment(state.audioIndex + 1)
    })
    audio.addEventListener('canplay', function () {
      state.audioLoading = false
      playButton.disabled = false
    })
    audio.addEventListener('error', function () {
      showAudioError()
    })
    state.audio = audio
    state.playButton = playButton
    state.playHint = hint
    body.append(player)
  }

  function renderOptions(body, question) {
    const options = text('div', 'qb option-list wj-quality-options', '')
    options.setAttribute('role', 'radiogroup')
    ;(Array.isArray(question.options) ? question.options : []).forEach(function (option) {
      const item = text('label', 'opt radio-option option-item or', '')
      if (question.type === 'AUDIO_RECOGNITION') item.classList.add('wj-emoji-option')
      item.setAttribute('role', 'radio')
      item.setAttribute('tabindex', '0')
      item.setAttribute('aria-checked', 'false')
      const input = document.createElement('input')
      input.type = 'radio'
      input.name = 'wj-quality-' + question.questionId
      input.tabIndex = -1
      const marker = text('span', 'radio-dot rd', '')
      const optionText = text('span', question.type === 'AUDIO_RECOGNITION' ? 'wj-emoji-text fx1' : 'fx1', option.text)
      item.append(input, marker, optionText)
      const select = function () {
        if (state.answerPending) return
        state.selected = option.optionId
        options.querySelectorAll('[role="radio"]').forEach(function (candidate) {
          candidate.classList.remove('wj-selected', 'is-active')
          candidate.setAttribute('aria-checked', 'false')
          const candidateInput = candidate.querySelector('input[type="radio"]')
          if (candidateInput) candidateInput.checked = false
        })
        input.checked = true
        item.classList.add('wj-selected', 'is-active')
        item.setAttribute('aria-checked', 'true')
        state.host.classList.remove('question-error')
      }
      item.addEventListener('click', select)
      item.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          select()
        }
      })
      options.appendChild(item)
    })
    body.append(options)
  }

  function renderQuestion(notifyHost) {
    const question = state.question
    if (!question || !state.host) return
    state.selected = ''
    state.view = 'question'
    state.submitting = false
    const body = baseQuestion(question.prompt)
    if (question.type === 'AUDIO_RECOGNITION') renderAudio(body, question)
    renderOptions(body, question)
    if (notifyHost !== false) {
      send({ type: 'QUALITY_CHECK_RENDERED', questionId: question.questionId })
    }
    requestAnimationFrame(function () {
      if (state.host && !state.preloaded) {
        state.host.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    })
  }

  function renderWrong() {
    if (state.audio) state.audio.pause()
    // 答错后重建当前题，彻底清掉选中样式、单选框状态、焦点和音频进度。
    renderQuestion(false)
  }

  function submitSelected() {
    if (state.view !== 'question' || state.submitting) return
    if (!state.selected) {
      if (state.host) {
        state.host.classList.remove('question-error')
        void state.host.offsetWidth
        state.host.classList.add('question-error')
        state.host.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
      showRequiredToast('请完成第' + String(state.displayNumber || '') + '题')
      return
    }
    state.submitting = true
    state.answerPending = true
    send({
      type: 'QUALITY_CHECK_ANSWER',
      questionId: state.question ? state.question.questionId : null,
      optionId: state.selected,
    })
  }

  function showRequiredToast(message) {
    const toast = text('div', 'wj-quality-required-toast', message)
    toast.style.cssText = 'position:fixed;top:50px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,0.75);color:#fff;padding:10px 20px;border-radius:8px;font-size:14px;z-index:99999;transition:opacity .3s;'
    document.body.appendChild(toast)
    window.setTimeout(function () {
      toast.style.opacity = '0'
      window.setTimeout(function () { toast.remove() }, 300)
    }, 2500)
  }

  function ensureVisible() {
    if (!state.active) return
    if (!state.host || !state.host.isConnected) {
      send({ type: 'QUALITY_CHECK_RENDER_FAILED', questionId: state.question && state.question.questionId })
      return
    }
    syncHostVisibility()
    const rect = state.host.getBoundingClientRect()
    if (!rect.width || !rect.height) {
      if (state.preloaded) return
      state.invisibleChecks += 1
      if (state.invisibleChecks >= 4) {
        send({ type: 'QUALITY_CHECK_RENDER_FAILED', questionId: state.question && state.question.questionId })
      }
    } else {
      state.invisibleChecks = 0
    }
  }

  function show(question) {
    if (!question || state.active) return
    clear()
    state.active = true
    state.question = question
    state.insertAfterQuestionIndex = Number(question.triggerAfterAnsweredCount) || 0
    state.preloaded = state.insertAfterQuestionIndex > 0
    const tryRender = function (attempt) {
      if (!state.active || state.question !== question) return
      if (createHost()) {
        renderQuestion()
        state.watchdog = window.setInterval(ensureVisible, 500)
        return
      }
      if (attempt < 12) {
        state.renderTimer = window.setTimeout(function () { tryRender(attempt + 1) }, 120)
        return
      }
      send({ type: 'QUALITY_CHECK_RENDER_FAILED', questionId: question.questionId })
    }
    tryRender(0)
  }

  function result(data) {
    if (!state.active || !data || String(data.questionId) !== String(state.question && state.question.questionId)) return
    if (data.retryable) {
      state.submitting = false
      showRequiredToast('校验未取得结果，当前答案已保留，请再次点击继续')
      return
    }
    if (data.passed) {
      const submissionResolve = state.submissionResolve
      const pendingNavigation = state.pendingNavigation
      const pendingForm = state.pendingForm
      const doneId = state.question ? state.question.questionId : null
      clear(true)
      if (state.shownQuestionIds && doneId != null) state.shownQuestionIds.add(String(doneId))
      window.requestAnimationFrame(function () {
        // 先预埋下一题；当前页仍有质检题时，继续留在本页完成校验。
        showNext()
        if (submissionResolve) {
          beforeSubmit().then(submissionResolve)
          return
        }
        if (state.active && (!state.anchor || isVisibleElement(state.anchor))) {
          if (state.host) state.host.scrollIntoView({ behavior: 'smooth', block: 'center' })
          return
        }
        if (pendingNavigation && pendingNavigation.isConnected && !pendingNavigation.disabled) {
          pendingNavigation.click()
        } else if (pendingForm && pendingForm.isConnected && typeof pendingForm.requestSubmit === 'function') {
          pendingForm.requestSubmit()
        }
      })
      return
    }
    renderWrong()
  }

  function clear(continuingSubmission) {
    if (state.submissionResolve && !continuingSubmission) state.submissionResolve(false)
    state.submissionResolve = null
    if (state.gate) state.gate.remove()
    state.gate = null
    state.active = false
    state.view = 'idle'
    state.submitting = false
    state.answerPending = false
    state.pendingNavigation = null
    state.pendingForm = null
    state.question = null
    state.insertAfterQuestionIndex = 0
    state.preloaded = false
    if (state.watchdog) window.clearInterval(state.watchdog)
    state.watchdog = null
    if (state.renderTimer) window.clearTimeout(state.renderTimer)
    state.renderTimer = null
    if (state.visibilityObserver) state.visibilityObserver.disconnect()
    state.visibilityObserver = null
    state.invisibleChecks = 0
    if (state.audio) state.audio.pause()
    state.audio = null
    state.audioUrls = []
    state.audioIndex = 0
    state.audioLoading = false
    state.playButton = null
    state.playHint = null
    state.description = null
    restoreQuestionNumbers()
    if (state.host && state.host.parentNode) state.host.parentNode.removeChild(state.host)
    state.host = null
    state.anchor = null
    state.selected = ''
  }

  function showNext() {
    if (!Array.isArray(state.questions) || state.questions.length === 0) return
    const next = state.questions.find(function (question) {
      if (!question) return false
      if (state.shownQuestionIds && state.shownQuestionIds.has(String(question.questionId))) return false
      return true
    })
    if (next) show(next)
  }

  function init(questions) {
    const list = Array.isArray(questions) ? questions.filter(function (q) { return q && q.questionId }) : []
    state.questions = list.slice().sort(function (a, b) {
      return Number(a.triggerAfterAnsweredCount || 0) - Number(b.triggerAfterAnsweredCount || 0)
    })
    state.shownQuestionIds = new Set()
    if (state.questions.length === 0) {
      clear()
      return
    }
    // 原逻辑：初始化时预埋第一道质检题，跟随分页显隐；答对后再预埋下一道
    show(state.questions[0])
  }

  // 最终提交统一补齐平台必答检查，跳题、隐藏与提前结束均不能跳过。
  function beforeSubmit() {
    if (!state.active) return Promise.resolve(true)
    if (state.submissionResolve) return Promise.resolve(false)
    return new Promise(function (resolve) {
      if (!state.host) {
        resolve(false)
        return
      }
      state.submissionResolve = resolve
      state.preloaded = false
      if (state.visibilityObserver) state.visibilityObserver.disconnect()
      const gate = text('div', 'wj-quality-gate', '')
      gate.style.cssText = 'position:fixed;inset:0;z-index:2147483647;overflow:auto;background:#fff;padding:24px;display:block;'
      gate.appendChild(text('h2', '', '平台必答检查'))
      state.host.removeAttribute('data-page')
      state.host.style.setProperty('display', 'block', 'important')
      gate.appendChild(state.host)
      const button = text('button', '', '继续')
      button.type = 'button'
      button.style.cssText = 'display:block;margin:24px auto;padding:10px 28px;cursor:pointer;'
      button.addEventListener('click', submitSelected)
      gate.appendChild(button)
      document.body.appendChild(gate)
      state.gate = gate
    })
  }

  document.addEventListener('click', function (event) {
    if (!state.active || !isVisibleElement(state.host)) return
    const target = event.target
    if (target && target.closest && target.closest(NAV_SELECTOR)) {
      event.preventDefault()
      event.stopImmediatePropagation()
      state.pendingNavigation = target.closest(NAV_SELECTOR)
      state.pendingForm = state.pendingNavigation.form || null
      submitSelected()
    }
  }, true)
  document.addEventListener('submit', function (event) {
    if (state.active && isVisibleElement(state.host)) {
      event.preventDefault()
      event.stopImmediatePropagation()
      state.pendingNavigation = event.submitter || null
      state.pendingForm = event.target
      submitSelected()
    }
  }, true)

  return {
    init: init,
    beforeSubmit: beforeSubmit,
    result: result,
    clear: clear,
  }
})()

;(function () {
  'use strict'

  window.SurveyComponents = window.SurveyComponents || {}

  // 检测平台并设置 body class
  function initPlatform() {
    try {
      var urlParams = new URLSearchParams(window.location.search)
      var platform = urlParams.get('platform')
      if (platform && (platform === 'pc' || platform === 'h5')) {
        document.body.classList.add('platform-' + platform)
      }
    } catch (e) {
      console.error('Platform detection failed:', e)
    }
  }

  // 立即执行平台检测
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPlatform)
  } else {
    initPlatform()
  }

  // 组件加载状态缓存
  var loadStatus = {}
  var callbacks = {}

  // CDN 基础路径（生产环境）
  var CDN_BASE = window.SURVEY_CHARTS_BASE || 'https://wejot-pro.oss-cn-shenzhen.aliyuncs.com/jscript/survey-components'

  // 组件路径映射（与 CDN 实际目录结构保持一致）
  var componentPaths = {
    cascade: '/cascade.js',
    region: '/region/region.js',
    datetime: '/datetime.js',
    weight: '/weight.js',
    signature: '/signature.js',
  }

  /**
   * 加载组件
   * @param {string} name - 组件名: cascade|region|datetime|weight|signature
   * @param {Function} callback - 加载完成后的回调
   */
  window.SurveyComponents.load = function (name, callback) {
    // 检查组件是否已加载
    if (window.SurveyComponents[name]) {
      callback()
      return
    }

    // 检查是否正在加载中
    if (loadStatus[name] === 'loading') {
      callbacks[name] = callbacks[name] || []
      callbacks[name].push(callback)
      return
    }

    // 开始加载
    loadStatus[name] = 'loading'
    callbacks[name] = [callback]

    var script = document.createElement('script')
    // 优先使用自定义路径（本地测试），否则使用默认路径
    var path =
      (window.SURVEY_CHARTS_PATHS && window.SURVEY_CHARTS_PATHS[name]) || componentPaths[name] || '/' + name + '.js'
    script.src = CDN_BASE + path
    script.async = true

    script.onload = function () {
      loadStatus[name] = 'loaded'
      // 执行所有等待的回调
      callbacks[name].forEach(function (cb) {
        try {
          cb()
        } catch (e) {
          console.error('组件 ' + name + ' 回调执行错误:', e)
        }
      })
      delete callbacks[name]
    }

    script.onerror = function () {
      loadStatus[name] = 'error'
      console.error('组件 ' + name + ' 加载失败:', script.src)
      // 可选：重试逻辑或执行错误回调
    }

    document.head.appendChild(script)
  }

  /**
   * 批量加载多个组件
   * @param {Array} names - 组件名数组
   * @param {Function} callback - 全部加载完成后的回调
   */
  window.SurveyComponents.loadMultiple = function (names, callback) {
    var loaded = 0
    var total = names.length

    if (total === 0) {
      callback()
      return
    }

    names.forEach(function (name) {
      window.SurveyComponents.load(name, function () {
        loaded++
        if (loaded === total) {
          callback()
        }
      })
    })
  }
})()

// ===== 滚动状态转发：将 iframe 内的滚动指标通过 postMessage 通知宿主 =====
;(function setupScrollForwarding() {
  // console.log('[survey-core][scroll-forward] installing')
  var pending = false
  var lastTarget = null

  // 检测提交/分页导航区是否被右下角 footer 遮挡
  // 遍历导航区内部可见按钮，取最靠右的元素作为代表
  function getSubmitMetrics() {
    try {
      var nav = document.querySelector('[data-survey-role="navigation"]')
      if (!nav) return null
      var viewportH = window.innerHeight || document.documentElement.clientHeight
      var viewportW = window.innerWidth || document.documentElement.clientWidth
      var children = nav.querySelectorAll('button, a, [type="submit"], [role="button"]')
      if (!children.length) return null
      var rightmost = null
      var maxRight = -Infinity
      for (var i = 0; i < children.length; i++) {
        var child = children[i]
        var r = child.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) continue
        if (r.right > maxRight) {
          maxRight = r.right
          rightmost = child
        }
      }
      if (!rightmost) return null
      var rect = rightmost.getBoundingClientRect()
      // 最右元素在视口之外时不做精确检测
      if (rect.top > viewportH || rect.bottom < 0) return null
      return {
        dist: Math.round(viewportH - rect.bottom), // 垂直：最右元素底部距视口底部
        rightDist: Math.round(viewportW - rect.right), // 水平：最右元素右侧距视口右侧
        width: Math.round(rect.width),
      }
    } catch (e) {
      return null
    }
  }

  function postFor(target) {
    var scrollTop, scrollHeight, clientHeight
    if (target === window || target === document) {
      var el = document.scrollingElement || document.documentElement
      scrollTop = el.scrollTop
      scrollHeight = el.scrollHeight
      clientHeight = el.clientHeight
    } else if (target instanceof Element) {
      scrollTop = target.scrollTop
      scrollHeight = target.scrollHeight
      clientHeight = target.clientHeight
    } else {
      return
    }
    try {
      window.parent.postMessage(
        {
          type: 'SURVEY_SCROLL',
          scrollTop: scrollTop,
          scrollHeight: scrollHeight,
          clientHeight: clientHeight,
          submitMetrics: getSubmitMetrics(),
          bodyFree: !!(document.body && document.body.classList.contains('free')),
        },
        '*',
      )
    } catch (e) {
      console.warn('[survey-core][scroll-forward] postMessage failed', e)
    }
  }

  function schedule(target) {
    lastTarget = target
    if (pending) return
    pending = true
    requestAnimationFrame(function () {
      pending = false
      postFor(lastTarget)
    })
  }

  // 文档级滚动（body / html）
  window.addEventListener(
    'scroll',
    function () {
      schedule(window)
    },
    { passive: true },
  )
  // 内部容器滚动（overflow:auto/scroll）走 capture 阶段
  document.addEventListener(
    'scroll',
    function (e) {
      schedule(e.target)
    },
    { passive: true, capture: true },
  )

  // 多个时机触发初始上报，确保宿主页一定能在 mount 后拿到当前尺寸
  function fireInitial(reason) {
    var el = document.scrollingElement || document.documentElement
    if (!el) return
    postFor(window)
  }
  setTimeout(function () {
    fireInitial('timeout-0')
  }, 0)
  if (document.readyState === 'complete') {
    setTimeout(function () {
      fireInitial('readystate-complete')
    }, 0)
  } else {
    window.addEventListener('load', function () {
      fireInitial('window-load')
    })
    document.addEventListener('readystatechange', function () {
      if (document.readyState === 'complete') fireInitial('readystatechange-complete')
    })
  }

  // 监听 body 尺寸变化（题目动态加载、回显数据、组件懒加载等），保证 footer 状态跟着内容变化
  if (typeof ResizeObserver !== 'undefined') {
    function startObservingBody() {
      if (!document.body) return false
      try {
        var ro = new ResizeObserver(function () {
          schedule(window)
        })
        ro.observe(document.body)
        if (document.documentElement) ro.observe(document.documentElement)
        return true
      } catch (e) {
        return false
      }
    }
    if (!startObservingBody()) {
      document.addEventListener('DOMContentLoaded', startObservingBody)
    }
  }
})()

// ===== 运行时状态转发：free 模式与页面样式 =====
;(function setupRuntimeStateForwarding() {
  let lastSignature = ''

  function isTransparentColor(color) {
    if (!color) return true
    const normalized = String(color).trim().toLowerCase()
    if (!normalized || normalized === 'transparent') return true
    if (normalized === 'rgba(0, 0, 0, 0)') return true

    const rgbaMatch = normalized.match(/^rgba\((.+)\)$/)
    if (rgbaMatch) {
      const parts = rgbaMatch[1].split(',').map(function (part) {
        return part.trim()
      })
      const alpha = Number.parseFloat(parts[3])
      return parts.length >= 4 && !Number.isNaN(alpha) && alpha === 0
    }

    const hslaMatch = normalized.match(/^hsla\((.+)\)$/)
    if (hslaMatch) {
      const hslaParts = hslaMatch[1].split(',').map(function (part) {
        return part.trim()
      })
      const hslaAlpha = Number.parseFloat(hslaParts[3])
      return hslaParts.length >= 4 && !Number.isNaN(hslaAlpha) && hslaAlpha === 0
    }

    return false
  }

  function getEffectiveBackgroundColor() {
    const candidates = [document.body, document.documentElement].filter(Boolean)
    for (let i = 0; i < candidates.length; i++) {
      try {
        const color = window.getComputedStyle(candidates[i]).backgroundColor
        if (!isTransparentColor(color)) return color
      } catch (e) {}
    }
    return '#ffffff'
  }

  function getRuntimeStyles() {
    return {
      backgroundColor: getEffectiveBackgroundColor(),
    }
  }

  function postRuntimeState() {
    if (!document.body) return

    const hasFreeClass = document.body.classList.contains('free')
    if (!hasFreeClass) return

    const payload = {
      type: 'SURVEY_RUNTIME_STATE',
      body: {
        className: document.body.className || '',
        hasFreeClass,
      },
      styles: getRuntimeStyles(),
      timestamp: Date.now(),
    }
    const signature = JSON.stringify({
      className: payload.body.className,
      hasFreeClass: payload.body.hasFreeClass,
      styles: payload.styles,
    })
    if (signature === lastSignature) return
    lastSignature = signature

    try {
      if (window.messagePort) window.messagePort.postMessage(payload)
      else window.parent.postMessage(payload, '*')
    } catch (e) {
      console.warn('[survey-core][runtime-state] postMessage failed', e)
    }
  }

  function scheduleRuntimeStatePost() {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(postRuntimeState)
    } else {
      setTimeout(postRuntimeState, 0)
    }
  }

  function startObservingBodyClass() {
    if (!document.body) return false
    scheduleRuntimeStatePost()

    if (typeof MutationObserver !== 'undefined') {
      try {
        const mo = new MutationObserver(function (mutations) {
          for (let i = 0; i < mutations.length; i++) {
            if (mutations[i].type === 'attributes' && mutations[i].attributeName === 'class') {
              scheduleRuntimeStatePost()
              break
            }
          }
        })
        mo.observe(document.body, { attributes: true, attributeFilter: ['class'] })
      } catch (e) {}
    }

    return true
  }

  if (!startObservingBodyClass()) {
    document.addEventListener('DOMContentLoaded', startObservingBodyClass)
  }
  window.addEventListener('load', scheduleRuntimeStatePost)
})()

// ===== 分享配额 PublicView（由 scripts/sync-share-quota-bridge.mjs 同步） =====
/* 分享配额 PublicView 求值。普通问卷 bridge 内嵌同一文件；不计算发布者执行计划。 */
;(function (root) {
  'use strict'
  function uuid(value) {
    return String(value || '').replace(/^\d+_\d+_/, '')
  }
  function choices(dimension, answer) {
    const options = dimension.options || []
    if (dimension.source !== 'QUESTION') {
      return { known: true, positions: dimension.matchedOptions || [] }
    }
    if (!answer || !answer.resolved) {
      return {
        known: false,
        positions: options.map((_, i) => {
          return i
        }),
      }
    }
    const values = answer.values || []
    const indexes = []
    values.forEach(value => {
      let i = options.findIndex(o => {
        return o.kind === 'VALUE' && String(o.value) === String(value)
      })
      if (i < 0) {
        i = options.findIndex(o => {
          return o.kind === 'OTHER'
        })
      }
      if (i >= 0 && !indexes.includes(i)) {
        indexes.push(i)
      }
    })
    if (!values.length) {
      let missing = options.findIndex(o => {
        return o.kind === 'MISSING'
      })
      if (missing < 0) {
        missing = options.findIndex(o => {
          return o.kind === 'OTHER'
        })
      }
      if (missing >= 0) {
        indexes.push(missing)
      }
    }
    return { known: true, positions: indexes }
  }
  function product(sets) {
    return sets.reduce(
      (rows, values) => {
        return rows.flatMap(row => {
          return values.map(v => {
            return row.concat(v)
          })
        })
      },
      [[]],
    )
  }
  function summary(cells) {
    if (
      !cells.length ||
      cells.some(c => {
        return !c
      })
    ) {
      return { known: false, full: false }
    }
    const result = {
      known: true,
      full: cells.some(c => {
        return c.full === true
      }),
    }
    if (
      cells.every(c => {
        return typeof c.remaining === 'number'
      })
    ) {
      result.remaining = Math.max(
        0,
        Math.min.apply(
          null,
          cells.map(c => {
            return c.remaining
          }),
        ),
      )
    }
    if (
      cells.every(c => {
        return typeof c.limit === 'number'
      })
    ) {
      result.limit = Math.min.apply(
        null,
        cells.map(c => {
          return c.limit
        }),
      )
    }
    return result
  }
  /**
   * answers: uuid -> {values:稳定答案值[], resolved:boolean}。
   * 未答题是可延展路径；明确跳过/不适用才命中MISSING；属地仅用Java matchedOptions。
   * 多选所有命中桶都必占；未答维度枚举可行延展，各路径先取必占桶最小余量，再合计互斥路径。
   */
  function evaluate(view, answers, candidate) {
    if (!view || !Array.isArray(view.dimensions) || !Array.isArray(view.cells)) {
      return { known: false, full: false }
    }
    const dimensions = view.dimensions
    const resolved = dimensions.map(d => {
      const key = uuid(d.questionUuid)
      let answer = answers && answers[key]
      if (candidate && key === uuid(candidate.questionUuid) && d.source === 'QUESTION') {
        const values = candidate.multiple && answer ? (answer.values || []).slice() : []
        if (!values.includes(String(candidate.value))) {
          values.push(String(candidate.value))
        }
        answer = { values, resolved: true }
      }
      return choices(d, answer)
    })
    const byKey = new Map(
      view.cells.map(cell => {
        return [cell.positions.join(','), cell]
      }),
    )
    if (view.mode === 'INDEPENDENT') {
      let required = []
      for (let i = 0; i < resolved.length; i++) {
        const selected = resolved[i]
        if (!selected.positions.length) {
          continue
        }
        const dimCells = selected.positions.map(p => {
          const positions = dimensions.map((_, j) => {
            return j === i ? p : -1
          })
          return byKey.get(positions.join(','))
        })
        if (selected.known) {
          required = required.concat(dimCells)
        } else {
          if (
            dimCells.some(c => {
              return !c
            })
          ) {
            return { known: false, full: false }
          }
          const possible = {
            full: dimCells.every(c => {
              return c.full === true
            }),
          }
          if (
            dimCells.every(c => {
              return typeof c.remaining === 'number'
            })
          ) {
            possible.remaining = dimCells.reduce((n, c) => {
              return n + Math.max(0, c.remaining)
            }, 0)
          }
          if (
            dimCells.every(c => {
              return typeof c.limit === 'number'
            })
          ) {
            possible.limit = dimCells.reduce((n, c) => {
              return n + c.limit
            }, 0)
          }
          required.push(possible)
        }
      }
      return summary(required)
    }
    // 任一已确认维度没有匹配桶时，不占任何交叉桶。
    if (
      resolved.some(d => {
        return !d.positions.length
      })
    ) {
      return { known: false, full: false }
    }
    const extensions = product(
      resolved.map(d => {
        return d.known ? [null] : d.positions
      }),
    )
    const paths = extensions.map(extension => {
      const requiredPositions = product(
        resolved.map((d, i) => {
          return d.known ? d.positions : [extension[i]]
        }),
      )
      return summary(
        requiredPositions.map(p => {
          return byKey.get(p.join(','))
        }),
      )
    })
    if (
      !paths.length ||
      paths.some(p => {
        return !p.known
      })
    ) {
      return { known: false, full: false }
    }
    const result = {
      known: true,
      full: paths.every(p => {
        return p.full
      }),
    }
    if (
      paths.every(p => {
        return typeof p.remaining === 'number'
      })
    ) {
      result.remaining = paths.reduce((n, p) => {
        return n + (p.full ? 0 : p.remaining)
      }, 0)
    }
    if (
      paths.every(p => {
        return typeof p.limit === 'number'
      })
    ) {
      result.limit = paths.reduce((n, p) => {
        return n + p.limit
      }, 0)
    }
    return result
  }
  function badge(state) {
    if (!state || !state.known) {
      return ''
    }
    if (state.full) {
      return '已满'
    }
    if (typeof state.remaining !== 'number') {
      return ''
    }
    return typeof state.limit === 'number' ? `${state.remaining}/共 ${state.limit}` : `剩余 ${state.remaining}`
  }
  root.WJShareQuota = { evaluate, badge, uuid }
})(typeof globalThis !== 'undefined' ? globalThis : window)

/* PublicView 的题内展示。只拥有 data-quota-* 禁选态，不改答案或题目逻辑。 */
;(function (root) {
  'use strict'
  root.WJShareQuota.createDomController = function (options) {
    let view = null
    let timer = null
    let pending = false
    const core = root.WJShareQuota
    const optionSelector = '[data-option],[data-scale-value],[data-dropdown-option],select option'
    function questionKey(q) {
      return core.uuid(q.getAttribute('data-question-uuid'))
    }
    function selected(el) {
      if (el.tagName === 'OPTION') {
        return el.selected
      }
      return (
        !!el.querySelector('input:checked') ||
        ['is-active', 'sel', 'active', 'selected'].some(c => {
          return el.classList.contains(c)
        }) ||
        el.getAttribute('data-selected') === 'true' ||
        el.getAttribute('aria-selected') === 'true'
      )
    }
    function value(el) {
      if (el.tagName === 'OPTION') {
        return el.value
      }
      const other = el.querySelector('[data-other-input]')
      if (other && other.value && other.value.trim()) {
        return other.value.trim()
      }
      const scale = el.getAttribute('data-scale-value')
      if (scale != null && scale !== '' && Number.isFinite(Number(scale))) {
        return String(Number(scale))
      }
      const stable =
        el.getAttribute('data-scale-value') ??
        el.getAttribute('data-option-value') ??
        el.getAttribute('data-dropdown-option')
      if (options.readOptionValue && el.hasAttribute('data-option')) {
        const question = el.closest('[data-question-uuid]')
        const dimension =
          question &&
          view &&
          view.dimensions.find(d => {
            return d.source === 'QUESTION' && core.uuid(d.questionUuid) === questionKey(question)
          })
        // 以公开配额的业务值为准；仅模板内部ID不能匹配时，读取选项文案。
        const usesStableValue =
          dimension &&
          dimension.options.some(option => {
            return option.kind === 'VALUE' && String(option.value) === stable
          })
        if (!usesStableValue) {
          return options.readOptionValue(el)
        }
      }
      if (stable != null && stable !== '') {
        return stable
      }
      if (options.readOptionValue) {
        return options.readOptionValue(el)
      }
      const input = el.querySelector('input')
      return input && input.value ? input.value : el.textContent.trim()
    }
    function questions() {
      return Array.from(document.querySelectorAll('[data-question-uuid]'))
    }
    function controls(el) {
      return el.tagName === 'OPTION' ? [el] : Array.from(el.querySelectorAll('input'))
    }
    function clear() {
      document
        .querySelectorAll(
          '[data-quota-badge],[data-quota-full],[data-quota-disabled],[data-quota-original-label],[data-quota-selected]',
        )
        .forEach(el => {
          el.removeAttribute('data-quota-badge')
          el.removeAttribute('data-quota-selected')
          el.removeAttribute('data-quota-full')
          if (el.hasAttribute('data-quota-disabled')) {
            el.disabled = false
            el.removeAttribute('data-quota-disabled')
          }
          if (el.hasAttribute('data-quota-original-label')) {
            const original = el.getAttribute('data-quota-original-label')
            if (original === '__absent__') {
              el.removeAttribute('label')
            } else {
              el.setAttribute('label', original)
            }
            el.removeAttribute('data-quota-original-label')
          }
        })
    }
    function answers() {
      const result = options.readAnswers ? options.readAnswers() : {}
      questions().forEach(q => {
        const key = questionKey(q)
        if (q.getAttribute('data-logic-visible') === 'false') {
          result[key] = { values: [], resolved: true }
          return
        }
        const opts = Array.from(q.querySelectorAll(optionSelector))
        const values = opts
          .filter(selected)
          .map(value)
          .filter(value => value !== '')
        // 未形成答案的题保留待定；历史AI答案可由readAnswers补齐。
        if (values.length) {
          result[key] = { values: Array.from(new Set(values)), resolved: true }
        } else if (!result[key]) {
          result[key] = { values: [], resolved: false }
        }
      })
      return result
    }
    function render() {
      pending = false
      clear()
      if (!view) {
        return
      }
      if (!document.getElementById('wj-quota-style')) {
        const style = document.createElement('style')
        style.id = 'wj-quota-style'
        style.textContent = [
          '[data-quota-badge]::after{content:attr(data-quota-badge);display:inline-block;margin-left:6px;padding:1px 8px;font-size:11px;font-weight:400;line-height:16px;color:rgba(0,0,0,.55);background:rgba(0,0,0,.06);border-radius:999px;vertical-align:middle;white-space:nowrap}',
          // 评分选项文字与余量上下展示；兼容普通问卷的新旧评分模板。
          '.sc[data-quota-badge],.scale-value[data-quota-badge],[data-scale-value][data-quota-badge]{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-width:0;white-space:normal;overflow-wrap:anywhere}',
          '.sc[data-quota-badge]::after,.scale-value[data-quota-badge]::after,[data-scale-value][data-quota-badge]::after{flex:0 0 auto;max-width:100%;box-sizing:border-box;margin-left:0;padding:1px 4px;white-space:normal;overflow-wrap:anywhere}',
          '[data-quota-selected="1"]::after{color:inherit;background:rgba(255,255,255,.18)}',
          '[data-quota-full="1"]{opacity:.45;cursor:not-allowed!important}',
        ].join('')
        document.head.appendChild(style)
      }
      const current = answers()
      const dims = view.dimensions.filter(d => {
        return d.source === 'QUESTION'
      })
      questions().forEach(q => {
        const key = questionKey(q)
        if (
          !dims.some(d => {
            return core.uuid(d.questionUuid) === key
          }) ||
          q.classList.contains('resume-readonly')
        ) {
          return
        }
        const multiple = !!q.querySelector('input[type="checkbox"]')
        Array.from(new Set(q.querySelectorAll(optionSelector))).forEach(el => {
          if (el.tagName === 'OPTION' && el.value === '') {
            return
          }
          const state = core.evaluate(view, current, { questionUuid: key, value: value(el), multiple })
          const badge = core.badge(state)
          if (badge && el.tagName === 'OPTION') {
            el.setAttribute(
              'data-quota-original-label',
              el.hasAttribute('label') ? el.getAttribute('label') : '__absent__',
            )
            el.setAttribute('label', `${el.label || el.textContent} · ${badge}`)
          } else if (badge) {
            el.setAttribute('data-quota-badge', badge)
            if (el.hasAttribute('data-scale-value') && selected(el)) {
              el.setAttribute('data-quota-selected', '1')
            }
          }
          if (state.known && state.full && !selected(el)) {
            el.setAttribute('data-quota-full', '1')
            controls(el).forEach(input => {
              if (!input.disabled) {
                input.disabled = true
                input.setAttribute('data-quota-disabled', '1')
              }
            })
          }
        })
      })
    }
    function schedule() {
      if (!pending) {
        pending = true
        setTimeout(render, 0)
      }
    }
    function refresh() {
      if (timer && options.requestRefresh) {
        options.requestRefresh()
      }
    }
    document.addEventListener('change', schedule)
    document.addEventListener(
      'click',
      event => {
        const target = event.target && event.target.closest && event.target.closest('[data-quota-full="1"]')
        if (target) {
          event.preventDefault()
          event.stopImmediatePropagation()
          return
        }
        schedule()
      },
      true,
    )
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        refresh()
      }
    })
    if (typeof MutationObserver !== 'undefined') {
      const observer = new MutationObserver(schedule)
      function observe() {
        if (document.body) {
          observer.observe(document.body, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ['class', 'data-selected', 'aria-selected', 'data-logic-visible'],
          })
        }
      }
      if (document.body) {
        observe()
      } else {
        document.addEventListener('DOMContentLoaded', observe, { once: true })
      }
    }
    return {
      apply(next, failed) {
        view = next && Array.isArray(next.cells) && Array.isArray(next.dimensions) ? next : null
        if (view && !timer) {
          timer = setInterval(refresh, 60000)
        }
        if (!view && !failed && timer) {
          clearInterval(timer)
          timer = null
        }
        schedule()
      },
      render,
      requestRefresh: refresh,

      clear,
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : window)

const QuotaBridge = globalThis.WJShareQuota.createDomController({
  readOptionValue: function (el) { var score = parseScaleValue(el); return score == null ? getOptionLabelText(el) : String(score) },
  requestRefresh: function () { var data = {type: 'QUOTA_REMAINING_REFRESH'}; if (window.messagePort) window.messagePort.postMessage(data); else window.parent.postMessage(data, '*') },
})
