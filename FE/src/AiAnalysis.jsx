import { aiFeedback } from './ai-feedback.js';
import React, { useEffect, useMemo, useState } from 'react';
import { Download, FileUp, Plus, Printer, RefreshCw, Trash2 } from 'lucide-react';
import { useWorkspace } from './App.jsx';
import { apiFetch } from './Auth.jsx';
import { Button, exportRows } from './components.jsx';

const TIMEZONE = 'Asia/Ho_Chi_Minh';
const CSV_COLUMNS = [
    'providerPostId',
    'periodStart',
    'periodEnd',
    'timezone',
    'measurementType',
    'reach',
    'impressions',
    'interactions',
    'linkClicks',
    'text'
];
const NUMBERS = ['reach', 'impressions', 'interactions', 'linkClicks'];
const TIMEZONES = ['Asia/Ho_Chi_Minh', 'Asia/Singapore', 'UTC'];
const KPI_LABELS = {
    postCount: 'Số bài đã chọn',
    postReachSum: 'Tổng lượt tiếp cận theo bài',
    impressionsSum: 'Tổng lượt hiển thị',
    interactionsSum: 'Tổng tương tác',
    linkClicksSum: 'Tổng nhấp liên kết',
    interactionRateByReach: 'Tỷ lệ tương tác',
    linkCTR: 'Tỷ lệ nhấp liên kết'
};
const analysisStatus = (status) =>
    ({ completed: 'Hoàn thành', failed: 'AI thất bại', reserved: 'Đang xử lý' })[status] ||
    'Không rõ trạng thái';
const emptyRow = () => ({
    providerPostId: '',
    periodStart: '',
    periodEnd: '',
    timezone: '',
    measurementType: 'period',
    reach: '',
    impressions: '',
    interactions: '',
    linkClicks: '',
    text: ''
});
const today = () => {
    const now = new Date();
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(now);
};

async function request(path, options = {}) {
    const response = await apiFetch(path, {
        ...options,
        headers: { 'Content-Type': 'application/json', ...options.headers }
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
        const error = new Error(body.error || 'Không thể hoàn tất yêu cầu.');
        error.analysis = body.analysis;
        throw error;
    }
    return body;
}

// Small RFC 4180 parser: quotes, escaped quotes, CRLF and embedded newlines.
function parseCsv(text) {
    const records = [];
    let row = [];
    let field = '';
    let quoted = false;
    const input = text.replace(/^\uFEFF/, '');
    for (let index = 0; index < input.length; index += 1) {
        const char = input[index];
        if (quoted) {
            if (char === '"' && input[index + 1] === '"') {
                field += '"';
                index += 1;
            } else if (char === '"') {
                quoted = false;
            } else {
                field += char;
            }
        } else if (char === '"') {
            if (field) throw new Error(`Dấu nháy CSV không hợp lệ ở dòng ${records.length + 1}.`);
            quoted = true;
        } else if (char === ',') {
            row.push(field);
            field = '';
        } else if (char === '\n' || char === '\r') {
            if (char === '\r' && input[index + 1] === '\n') index += 1;
            row.push(field);
            if (row.some((value) => value.trim())) records.push(row);
            row = [];
            field = '';
        } else {
            field += char;
        }
    }
    if (quoted) throw new Error('CSV có ô chưa đóng dấu nháy.');
    row.push(field);
    if (row.some((value) => value.trim())) records.push(row);
    if (records.length < 2) throw new Error('CSV cần hàng tiêu đề và ít nhất một bài.');
    const headers = records.shift().map((value) => value.trim());
    if (new Set(headers).size !== headers.length || !headers.includes('providerPostId')) {
        throw new Error(
            'Tệp thiếu cột mã bài viết hoặc có tên cột bị lặp. Hãy tải tệp mẫu và giữ nguyên hàng tiêu đề.'
        );
    }
    const unknown = headers.filter((name) => !CSV_COLUMNS.includes(name));
    if (unknown.length) throw new Error(`Cột CSV không hỗ trợ: ${unknown.join(', ')}.`);
    if (records.length > 30) throw new Error('Mỗi lần nhập tối đa 30 bài.');
    return records.map((values, index) => {
        if (values.length !== headers.length) {
            throw new Error(`Dòng ${index + 2} có số cột khác hàng tiêu đề.`);
        }
        const parsed = Object.fromEntries(headers.map((key, i) => [key, values[i]]));
        return { ...emptyRow(), ...parsed, measurementType: parsed.measurementType || 'period' };
    });
}

function validateRows(rows, periodStart, periodEnd, timezone) {
    const errors = [];
    const validDate = (value) =>
        /^\d{4}-\d{2}-\d{2}$/.test(value) &&
        !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
        new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
    if (!validDate(periodStart) || !validDate(periodEnd) || periodStart > periodEnd) {
        errors.push('Chọn kỳ đo hợp lệ, ngày bắt đầu không sau ngày kết thúc.');
    }
    if (!rows.length || rows.length > 30) errors.push('Chọn từ 1 đến 30 bài.');
    const seen = new Map();
    rows.forEach((row, index) => {
        const line = `Dòng ${index + 1}`;
        const id = row.providerPostId.trim();
        const start = row.periodStart || periodStart;
        const end = row.periodEnd || periodEnd;
        if (!id) errors.push(`${line}: chưa nhập mã bài viết.`);
        else if (id.length > 160 || !/^[A-Za-z0-9_.:-]+$/.test(id)) {
            errors.push(`${line}: mã bài viết không hợp lệ.`);
        }
        if (
            !validDate(start) ||
            !validDate(end) ||
            start > end ||
            start < periodStart ||
            end > periodEnd
        ) {
            errors.push(`${line}: kỳ đo không nằm trong kỳ báo cáo.`);
        }
        if (row.timezone && row.timezone !== timezone) {
            errors.push(`${line}: múi giờ phải trùng kỳ báo cáo.`);
        }
        if (row.measurementType !== 'period') {
            errors.push(`${line}: không dùng số liệu tích lũy; cần số đo theo kỳ.`);
        }
        for (const key of NUMBERS) {
            const value = String(row[key] ?? '').trim();
            if (value && (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)))) {
                errors.push(`${line}: ${measures[key]} phải là số nguyên không âm hoặc để trống.`);
            }
        }
        if (row.text.length > 1000) errors.push(`${line}: nội dung vượt 1.000 ký tự.`);
        if (id && start && end) {
            const earlier = seen.get(id) || [];
            const overlap = earlier.find((record) => start <= record.end && end >= record.start);
            if (overlap) {
                const message =
                    overlap.start === start && overlap.end === end
                        ? 'cùng ghi số liệu của một bài viết trong cùng khoảng thời gian.'
                        : 'có ngày trùng nhau cho cùng một bài viết.';
                errors.push(
                    `Dòng ${overlap.line} và dòng ${index + 1} ${message} Hãy xóa dòng thừa hoặc sửa ngày để tránh tính hai lần.`
                );
            }
            seen.set(id, [...earlier, { start, end, line: index + 1 }]);
        }
    });
    return errors;
}

function valueLabel(metric) {
    if (!metric || metric.value === null || metric.value === undefined) return 'Chưa tính được';
    return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(metric.value)}${metric.unit === '%' ? '%' : metric.unit ? ` ${metric.unit}` : ''}`;
}

const measures = {
    reach: 'Lượt tiếp cận',
    impressions: 'Lượt hiển thị',
    interactions: 'Lượt tương tác',
    linkClicks: 'Lượt nhấp liên kết',
    interactionRateByReach: 'Tỷ lệ tương tác',
    linkCTR: 'Tỷ lệ nhấp liên kết'
};
const displayDate = (date) => date?.split('-').reverse().join('/');
function groupName(group) {
    return group === 'TOTAL'
        ? 'Tất cả bài đã chọn'
        : /^P[0-9]+$/.test(group)
          ? 'Bài ' + group.slice(1)
          : 'Bài đã chọn';
}
function describe(fact, byId) {
    const [group, key] = fact.id.split('_');
    const scope = groupName(group);
    const label = measures[key] || 'Chỉ số';
    const pair =
        key === 'interactionRateByReach'
            ? ['interactions', 'reach']
            : key === 'linkCTR'
              ? ['linkClicks', 'impressions']
              : null;
    let detail = '';
    if (pair) {
        const [a, b] = pair.map((k) => byId.get(group + '_' + k)?.value);
        if (a != null && b > 0)
            detail =
                a.toLocaleString('vi-VN') +
                ' ' +
                measures[pair[0]].toLowerCase() +
                ' trên ' +
                b.toLocaleString('vi-VN') +
                ' ' +
                measures[pair[1]].toLowerCase() +
                ', tương ứng ' +
                valueLabel(fact) +
                '.';
    }
    const note = {
        reach: 'Một người xem nhiều bài có thể được tính ở từng bài.',
        impressions: 'Mỗi lần bài viết xuất hiện được tính một lượt.',
        interactions: 'Số lần người xem tương tác với bài viết.',
        linkClicks: 'Số lần người xem nhấp vào liên kết trong bài.'
    };
    return {
        label,
        scope,
        detail: fact.reason ? 'Chưa đủ số liệu để tính chỉ số này.' : detail || note[key] || ''
    };
}
function FactDetails({ fact, byId }) {
    const { scope, detail } = describe(fact, byId);
    return (
        <div className="ai-evidence-detail">
            <p>
                {scope} · {displayDate(fact.periodStart)} – {displayDate(fact.periodEnd)}
            </p>
            {detail && <p>{detail}</p>}
        </div>
    );
}
function PostComparison({ facts }) {
    const groups = new Map();
    for (const fact of facts) {
        const [group, key] = fact.id.split('_');
        if (!groups.has(group)) groups.set(group, { sample: fact, metrics: new Map() });
        groups.get(group).metrics.set(key, fact);
    }
    const entries = [...groups.values()];
    const first = facts[0];
    const samePeriod = facts.every(
        (f) => f.periodStart === first.periodStart && f.periodEnd === first.periodEnd
    );
    const period = (f) => displayDate(f.periodStart) + ' – ' + displayDate(f.periodEnd);
    return (
        <section className="ai-panel" aria-labelledby="ai-facts-title">
            <div className="ai-section-heading">
                <div>
                    <p className="ai-eyebrow">CHI TIẾT THEO BÀI</p>
                    <h2 id="ai-facts-title">So sánh hiệu quả bài viết</h2>
                </div>
                {samePeriod && <span>{period(first)}</span>}
            </div>
            <div className="ai-fact-list">
                <div
                    className="ai-compare-wrap"
                    tabIndex={0}
                    role="region"
                    aria-label="Số liệu từng bài"
                >
                    <table className="ai-compare">
                        <thead>
                            <tr>
                                <th scope="col">Bài viết</th>
                                {Object.entries(measures).map(([key, label]) => (
                                    <th key={key} scope="col">
                                        {label}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {entries.map(({ sample, metrics }) => (
                                <tr key={sample.id}>
                                    <th scope="row">
                                        {sample.id.startsWith('TOTAL_')
                                            ? 'Tổng hợp'
                                            : groupName(sample.id.split('_')[0])}
                                        {!samePeriod && <small>{period(sample)}</small>}
                                    </th>
                                    {Object.keys(measures).map((key) => {
                                        const metric = metrics.get(key);
                                        return (
                                            <td key={key}>
                                                {metric?.value == null
                                                    ? '—'
                                                    : valueLabel(metric).replace(' lượt', '')}
                                            </td>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <details>
                    <summary>Cách tính các tỷ lệ</summary>
                    <div className="ai-evidence-detail">
                        <p>
                            Tỷ lệ tương tác là số lượt tương tác trên 100 lượt tiếp cận. Tỷ lệ nhấp
                            là số lượt nhấp liên kết trên 100 lượt hiển thị.
                        </p>
                        <p>
                            Dòng tổng hợp dùng tổng số lượt của các bài đã chọn. Dấu gạch ngang cho
                            biết chưa đủ số liệu để tính.
                        </p>
                    </div>
                </details>
            </div>
        </section>
    );
}
function DataReview({ data }) {
    const { scope, posts, facts } = data;
    const byId = new Map(facts.map((f) => [f.id, f]));
    const source = { demo: 'Dữ liệu minh họa', manual: 'Nhập thủ công', csv: 'Tệp CSV' }[
        scope.source
    ];
    return (
        <div className="ai-review">
            <p>
                {displayDate(scope.periodStart)} – {displayDate(scope.periodEnd)} · {posts.length}{' '}
                bài viết · {source}
            </p>
            <dl>
                {facts
                    .filter((f) => f.id.startsWith('TOTAL_'))
                    .map((f) => (
                        <div key={f.id}>
                            <dt>{describe(f, byId).label}</dt>
                            <dd>{valueLabel(f)}</dd>
                        </div>
                    ))}
            </dl>
            <details className="ai-payload">
                <summary>Xem số liệu từng bài</summary>
                {posts.map((post, i) => {
                    const rows = facts.filter((f) => f.providerPostId === post.providerPostId);
                    return (
                        <div key={post.providerPostId}>
                            <strong>
                                Bài {i + 1} · {displayDate(rows[0]?.periodStart)} –{' '}
                                {displayDate(rows[0]?.periodEnd)}
                            </strong>
                            <dl>
                                {rows.map((f) => (
                                    <div key={f.id}>
                                        <dt>{describe(f, byId).label}</dt>
                                        <dd>{valueLabel(f)}</dd>
                                    </div>
                                ))}
                            </dl>
                        </div>
                    );
                })}
            </details>
            {posts.map(
                (post, i) =>
                    post.text && (
                        <p key={post.providerPostId}>
                            <strong>Bài {i + 1}</strong> · {post.text}
                        </p>
                    )
            )}
        </div>
    );
}
function Report({ analysis, onExport }) {
    const report = analysis.report;
    const facts = analysis.facts || [];
    const byId = new Map(facts.map((fact) => [fact.id, fact]));
    return (
        <section className="ai-panel ai-report" aria-labelledby="ai-report-title">
            <div className="ai-section-heading">
                <div>
                    <p className="ai-eyebrow">04 · BÁO CÁO ĐÃ LƯU</p>
                    <h2 id="ai-report-title">
                        Phân tích từ {displayDate(analysis.periodStart)} đến{' '}
                        {displayDate(analysis.periodEnd)}
                    </h2>
                    <small>
                        {new Date(analysis.createdAt).toLocaleString('vi-VN')} ·{' '}
                        {analysisStatus(analysis.status)} {analysis.model && ` · ${analysis.model}`}
                    </small>
                </div>
                <div className="ai-actions ai-print-actions">
                    <Button icon={Download} onClick={onExport}>
                        Xuất CSV
                    </Button>
                    <Button icon={Printer} onClick={() => window.print()}>
                        In báo cáo
                    </Button>
                </div>
            </div>
            {analysis.error && (
                <p className="ai-alert" role="alert">
                    {aiFeedback(analysis.error)}
                </p>
            )}
            {report ? (
                <>
                    <p className="ai-summary">{report.summary}</p>
                    <div className="ai-report-columns">
                        <div>
                            <h3>Nhận xét có căn cứ</h3>
                            {report.findings?.length ? (
                                report.findings.map((finding, index) => (
                                    <article className="ai-finding" key={index}>
                                        <p>{finding.explanation}</p>
                                        <Evidence ids={finding.factIds} byId={byId} />
                                    </article>
                                ))
                            ) : (
                                <p className="ai-muted">Không có nhận xét.</p>
                            )}
                        </div>
                        <div>
                            <h3>Đề xuất thử nghiệm</h3>
                            {report.recommendations?.length ? (
                                report.recommendations.slice(0, 3).map((item, index) => (
                                    <article className="ai-finding" key={index}>
                                        <strong>
                                            {index + 1}. {item.action}
                                        </strong>
                                        <p>{item.rationale}</p>
                                        <small>Quan sát kỳ sau: {item.expectedObservation}</small>
                                        <Evidence ids={item.factIds} byId={byId} />
                                    </article>
                                ))
                            ) : (
                                <p className="ai-muted">Không có đề xuất đủ căn cứ.</p>
                            )}
                        </div>
                    </div>
                    <h3>Giới hạn phân tích</h3>
                    <ul className="ai-limitations">
                        {(report.limitations || []).map((item, index) => (
                            <li key={index}>{item}</li>
                        ))}
                    </ul>
                </>
            ) : (
                <p className="ai-muted">
                    {analysis.status === 'reserved'
                        ? 'Yêu cầu AI đang xử lý. Tải lại lịch sử sau ít phút để xem kết quả.'
                        : 'AI chưa trả báo cáo hợp lệ. Bạn vẫn có thể xem KPI và căn cứ đã tính.'}
                </p>
            )}
            <p className="ai-footnote">
                Phạm vi: {analysis.kpis?.postCount?.value ?? '—'} bài được chọn; kết quả không đại
                diện toàn Page khi còn bài ngoài tập này. Đề xuất cần người dùng tự xem xét và thực
                hiện.
            </p>
        </section>
    );
}

function Evidence({ ids = [], byId }) {
    return (
        <div className="ai-evidence">
            {ids.map((id) => {
                const fact = byId.get(id);
                if (!fact) return null;
                return (
                    <details key={id}>
                        <summary>
                            {describe(fact, byId).label}: {valueLabel(fact)}{' '}
                            <span>· xem căn cứ</span>
                        </summary>
                        <FactDetails fact={fact} byId={byId} />
                    </details>
                );
            })}
        </div>
    );
}

export default function AiAnalysis() {
    const { user, social, socialLoading, socialError, refreshSocial } = useWorkspace();
    const canWrite = ['admin', 'manager'].includes(user.role);
    const pages = (social.accounts || []).filter((account) => account.platform === 'Facebook');
    const [pageId, setPageId] = useState('');
    const [periodStart, setPeriodStart] = useState(() => {
        const day = new Date(`${today()}T00:00:00+07:00`);
        day.setUTCDate(day.getUTCDate() - 7);
        return day.toISOString().slice(0, 10);
    });
    const [periodEnd, setPeriodEnd] = useState(today);
    const [timezone, setTimezone] = useState(TIMEZONE);
    const [source, setSource] = useState('manual');
    const [sourceLabel, setSourceLabel] = useState('');
    const [rows, setRows] = useState([emptyRow()]);
    const [imported, setImported] = useState(null);
    const [analysis, setAnalysis] = useState(null);
    const [includeText, setIncludeText] = useState(false);
    const [status, setStatus] = useState(null);
    const [history, setHistory] = useState([]);
    const [historyTotal, setHistoryTotal] = useState(0);
    const [busy, setBusy] = useState('');
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [historyError, setHistoryError] = useState('');
    const [historyLoading, setHistoryLoading] = useState(true);
    const validation = useMemo(
        () => validateRows(rows, periodStart, periodEnd, timezone),
        [rows, periodStart, periodEnd, timezone]
    );
    const selectedPage = pages.find((account) => account.pageId === pageId);
    const disclosure = includeText ? imported?.aiPayloadWithText : imported?.aiPayload;
    const aiAvailable = Boolean(
        status?.ready && status.providerConfigured && status.available && status.remainingToday > 0
    );
    const aiStatusLabel = !status
        ? 'Đang kiểm tra AI…'
        : !status.ready || !status.providerConfigured || !status.available
          ? 'AI tạm thời chưa sẵn sàng'
          : status.remainingToday <= 0
            ? 'Đã hết lượt phân tích hôm nay'
            : `Còn ${status.remainingToday} lượt phân tích hôm nay`;

    async function loadHistory(offset = 0) {
        setHistoryLoading(true);
        setHistoryError('');
        try {
            const result = await request(`/api/ai/analyses?limit=20&offset=${offset}`);
            setHistory(offset ? (current) => [...current, ...result.items] : result.items);
            setHistoryTotal(result.total);
        } catch (cause) {
            setHistoryError(aiFeedback(cause.message, 'tải lịch sử báo cáo'));
        } finally {
            setHistoryLoading(false);
        }
    }
    useEffect(() => {
        let active = true;
        request('/api/ai/status')
            .then((result) => {
                if (active) setStatus(result);
            })
            .catch((cause) => {
                if (active) setStatus({ ready: false, error: cause.message });
            });
        loadHistory();
        return () => {
            active = false;
        };
    }, []);
    useEffect(() => {
        if (!pageId && pages.length) setPageId(pages[0].pageId);
    }, [pageId, pages]);
    function invalidate() {
        setImported(null);
        setAnalysis(null);
        setNotice('');
    }
    function editRow(index, field, value) {
        setRows((current) =>
            current.map((row, i) => (i === index ? { ...row, [field]: value } : row))
        );
        invalidate();
    }
    async function upload(event) {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        setError('');
        if (file.size > 256 * 1024) {
            setError('CSV tối đa 256 KB.');
            return;
        }
        try {
            const next = parseCsv(await file.text());
            setRows(next);
            setSource((current) => (current === 'demo' ? 'demo' : 'csv'));
            setSourceLabel(file.name);
            invalidate();
        } catch (cause) {
            setError(cause.message);
        }
    }
    function template() {
        exportRows(
            [
                {
                    providerPostId: 'PAGEID_POSTID',
                    periodStart,
                    periodEnd,
                    timezone,
                    measurementType: 'period',
                    reach: 100,
                    impressions: 150,
                    interactions: 8,
                    linkClicks: 2,
                    text: ''
                }
            ],
            CSV_COLUMNS.map((key) => ({ key, label: key })),
            'omni-ai-analysis-template'
        );
    }
    async function saveImport() {
        setError('');
        setNotice('');
        if (!pageId) return setError('Chọn một Facebook Page đã liên kết.');
        if (validation.length) return setError(validation.join(' '));
        setBusy('import');
        try {
            const body = await request('/api/ai/imports', {
                method: 'POST',
                body: JSON.stringify({
                    pageId,
                    periodStart,
                    periodEnd,
                    timezone,
                    source,
                    sourceLabel: sourceLabel.trim() || undefined,
                    rows: rows.map((row) => ({
                        providerPostId: row.providerPostId.trim(),
                        ...(row.periodStart ? { periodStart: row.periodStart } : {}),
                        ...(row.periodEnd ? { periodEnd: row.periodEnd } : {}),
                        ...(row.timezone ? { timezone: row.timezone } : {}),
                        measurementType: row.measurementType,
                        ...Object.fromEntries(
                            NUMBERS.map((key) => [key, row[key] === '' ? null : Number(row[key])])
                        ),
                        ...(row.text.trim() ? { text: row.text.trim() } : {})
                    }))
                })
            });
            setImported(body);
            setAnalysis(null);
            setIncludeText(false);
            setNotice('Đã lưu số liệu và tính KPI. Kiểm tra dữ liệu gửi AI trước khi tiếp tục.');
        } catch (cause) {
            setError(aiFeedback(cause.message, 'lưu số liệu'));
        } finally {
            setBusy('');
        }
    }
    async function runAnalysis() {
        if (!imported) return;
        setBusy('analysis');
        setError('');
        setNotice('');
        try {
            const body = await request('/api/ai/analyses', {
                method: 'POST',
                body: JSON.stringify({ importId: imported.import.id, includeText })
            });
            setAnalysis(body.analysis);
            setNotice(
                body.cached ? 'Đã mở báo cáo có sẵn cho cùng dữ liệu.' : 'Đã lưu báo cáo phân tích.'
            );
        } catch (cause) {
            if (cause.analysis) setAnalysis(cause.analysis);
            setError(aiFeedback(cause.message, 'phân tích'));
        } finally {
            setBusy('');
            loadHistory();
            request('/api/ai/status')
                .then(setStatus)
                .catch(() => {});
        }
    }
    async function openHistory(id) {
        setBusy('history');
        setError('');
        try {
            const body = await request(`/api/ai/analyses/${encodeURIComponent(id)}`);
            setAnalysis(body.analysis);
            const importId = body.analysis.importId;
            if (importId) {
                const importedBody = await request(
                    `/api/ai/imports/${encodeURIComponent(importId)}`
                );
                setImported(importedBody);
                setIncludeText(false);
            }
            document.getElementById('ai-results')?.scrollIntoView({ behavior: 'smooth' });
        } catch (cause) {
            setError(aiFeedback(cause.message, 'mở báo cáo'));
        } finally {
            setBusy('');
        }
    }
    function exportReport() {
        if (!analysis) return;
        const byId = new Map((analysis.facts || []).map((f) => [f.id, f]));
        const evidence = (ids) =>
            ids
                .map((id) => byId.get(id))
                .filter(Boolean)
                .map((f) => {
                    const { scope, label } = describe(f, byId);
                    return scope + ' · ' + label + ' ' + valueLabel(f);
                })
                .join(' | ');
        const lines = [
            {
                section: 'Tóm tắt',
                text:
                    analysis.report?.summary || (analysis.error ? aiFeedback(analysis.error) : ''),
                factIds: ''
            },
            ...(analysis.report?.findings || []).map((item) => ({
                section: 'Nhận xét',
                text: item.explanation,
                factIds: evidence(item.factIds)
            })),
            ...(analysis.report?.recommendations || []).map((item) => ({
                section: 'Đề xuất',
                text: `${item.action} — ${item.rationale} — Quan sát: ${item.expectedObservation}`,
                factIds: evidence(item.factIds)
            })),
            ...(analysis.facts || []).map((fact) => ({
                section: 'Số liệu',
                text: describe(fact, byId).detail,
                factIds: evidence([fact.id])
            }))
        ];
        exportRows(
            lines,
            [
                { key: 'section', label: 'Loại' },
                { key: 'text', label: 'Nội dung' },
                { key: 'factIds', label: 'Số liệu làm căn cứ' }
            ],
            `ai-analysis-${analysis.id}`
        );
    }

    const currentKpis = analysis?.kpis || imported?.kpis;
    const currentFacts = analysis?.facts || imported?.facts;

    const currentLimitations = (analysis?.limitations || imported?.limitations || []).filter(
        (item) => !item.startsWith('Tổng reach theo bài') && !item.startsWith('Báo cáo chỉ gồm ')
    );
    return (
        <div className="ai-analysis">
            <div className="ai-toolbar">
                <div>
                    <p className="ai-eyebrow">FACEBOOK PAGE · THEO KỲ ĐO</p>
                    <h2>Phân tích hiệu quả bài viết</h2>
                    <p>Chọn tối đa 30 bài và kiểm tra số liệu trước khi yêu cầu AI phân tích.</p>
                </div>
                <span className={`ai-provider-state ${aiAvailable ? 'ready' : ''}`}>
                    {aiStatusLabel}
                </span>
            </div>
            <nav className="analysis-steps" aria-label="Các bước phân tích">
                {[
                    ['ai-input-title', 'Nhập số liệu', true],
                    ['ai-kpi-title', 'Xem chỉ số', currentKpis],
                    ['ai-disclosure-title', 'Xem dữ liệu gửi AI', imported],
                    ['ai-report-title', 'Đọc nhận xét', analysis]
                ].map(([id, label, available], i) => (
                    <button
                        key={id}
                        disabled={!available}
                        onClick={() => {
                            const title = document.getElementById(id);
                            if (title) {
                                title.tabIndex = -1;
                                title.focus({ preventScroll: true });
                                title.closest('section').scrollIntoView({ block: 'start' });
                            }
                        }}
                    >
                        <span>0{i + 1}</span>
                        {label}
                    </button>
                ))}
            </nav>
            {error && (
                <div className="ai-alert" role="alert">
                    {error}
                </div>
            )}
            {notice && (
                <div className="ai-notice" role="status">
                    {notice}
                </div>
            )}
            <div className="ai-layout">
                <div className="ai-primary">
                    <section className="ai-panel" aria-labelledby="ai-input-title">
                        <div className="ai-section-heading">
                            <div>
                                <p className="ai-eyebrow">01 · SỐ LIỆU NGUỒN</p>
                                <h2 id="ai-input-title">Chọn Page và kỳ đo</h2>
                            </div>
                        </div>
                        <div className="ai-fields">
                            <label>
                                Facebook Page
                                <select
                                    value={pageId}
                                    onChange={(event) => {
                                        setPageId(event.target.value);
                                        invalidate();
                                    }}
                                    disabled={!canWrite}
                                >
                                    <option value="">Chọn Page đã liên kết</option>
                                    {pages.map((page) => (
                                        <option key={page.pageId} value={page.pageId}>
                                            {page.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label>
                                Từ ngày
                                <input
                                    type="date"
                                    value={periodStart}
                                    onChange={(event) => {
                                        setPeriodStart(event.target.value);
                                        invalidate();
                                    }}
                                    disabled={!canWrite}
                                />
                            </label>
                            <label>
                                Đến ngày
                                <input
                                    type="date"
                                    value={periodEnd}
                                    onChange={(event) => {
                                        setPeriodEnd(event.target.value);
                                        invalidate();
                                    }}
                                    disabled={!canWrite}
                                />
                            </label>
                            <label>
                                Múi giờ
                                <select
                                    value={timezone}
                                    onChange={(event) => {
                                        setTimezone(event.target.value);
                                        invalidate();
                                    }}
                                    disabled={!canWrite}
                                >
                                    {TIMEZONES.map((zone) => (
                                        <option key={zone} value={zone}>
                                            {zone === TIMEZONE
                                                ? 'Việt Nam (GMT+7)'
                                                : zone === 'Asia/Singapore'
                                                  ? 'Singapore (GMT+8)'
                                                  : 'UTC'}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        </div>
                        <p className="ai-helper">
                            Nhập số liệu trong kỳ và múi giờ đã chọn. Không dùng số liệu tích lũy từ
                            khi đăng bài.
                        </p>
                        {socialLoading && <p role="status">Đang tải Facebook Page…</p>}
                        {socialError && (
                            <p className="ai-alert" role="alert">
                                {socialError}{' '}
                                <button type="button" onClick={refreshSocial}>
                                    Thử lại
                                </button>
                            </p>
                        )}
                        {!socialLoading && !pages.length && (
                            <p className="ai-empty">
                                Chưa có Facebook Page đã liên kết. Liên kết Page trong mục Liên kết
                                tài khoản để nhập dữ liệu.
                            </p>
                        )}
                        {canWrite && (
                            <>
                                <div className="ai-source-line">
                                    <label>
                                        Nguồn dữ liệu
                                        <select
                                            value={source}
                                            onChange={(event) => {
                                                setSource(event.target.value);
                                                invalidate();
                                            }}
                                        >
                                            <option value="manual">Nhập tay</option>
                                            <option value="csv">Tệp CSV</option>
                                            <option value="demo">Dữ liệu minh họa</option>
                                        </select>
                                    </label>
                                    <label>
                                        Mô tả nguồn
                                        <input
                                            value={sourceLabel}
                                            maxLength={120}
                                            onChange={(event) => {
                                                setSourceLabel(event.target.value);
                                                invalidate();
                                            }}
                                            placeholder="Ví dụ: Meta Insights, ghi nhận ngày…"
                                        />
                                    </label>
                                </div>
                                {source === 'demo' && (
                                    <p className="ai-demo-label">
                                        Dữ liệu tổng hợp để minh họa. Không dùng để kết luận hiệu
                                        quả thật.
                                    </p>
                                )}
                                <div className="ai-actions">
                                    <label className="ai-file-button">
                                        <FileUp size={16} /> Chọn CSV
                                        <input
                                            type="file"
                                            accept=".csv,text/csv"
                                            onChange={upload}
                                            className="sr-only"
                                        />
                                    </label>
                                    <Button icon={Download} onClick={template}>
                                        Tải CSV mẫu
                                    </Button>
                                </div>
                            </>
                        )}
                        <p className="ai-helper">
                            Để trống ô chưa có số liệu. Nếu không nhập ngày, hệ thống dùng khoảng
                            thời gian đã chọn ở trên.
                        </p>
                        {canWrite && (
                            <div className="ai-table-wrap">
                                <table className="ai-input-table">
                                    <thead>
                                        <tr>
                                            <th scope="col">Dòng</th>
                                            <th scope="col">Mã bài viết</th>
                                            <th scope="col">Từ ngày</th>
                                            <th scope="col">Đến ngày</th>
                                            <th scope="col">Múi giờ</th>
                                            <th scope="col">Kiểu đo</th>
                                            <th scope="col">Tiếp cận</th>
                                            <th scope="col">Hiển thị</th>
                                            <th scope="col">Tương tác</th>
                                            <th scope="col">Nhấp liên kết</th>
                                            <th scope="col">Nội dung tùy chọn</th>
                                            <th scope="col" aria-label="Xóa bài" />
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {rows.map((row, index) => (
                                            <tr key={index}>
                                                <th scope="row">{index + 1}</th>
                                                <td>
                                                    <input
                                                        aria-label={`Mã bài viết số ${index + 1}`}
                                                        value={row.providerPostId}
                                                        onChange={(event) =>
                                                            editRow(
                                                                index,
                                                                'providerPostId',
                                                                event.target.value
                                                            )
                                                        }
                                                        placeholder="Mã bài viết"
                                                    />
                                                </td>
                                                {['periodStart', 'periodEnd'].map((key) => (
                                                    <td key={key}>
                                                        <input
                                                            type="date"
                                                            aria-label={`${key === 'periodStart' ? 'Từ ngày' : 'Đến ngày'} bài ${index + 1}`}
                                                            value={row[key]}
                                                            onChange={(event) =>
                                                                editRow(
                                                                    index,
                                                                    key,
                                                                    event.target.value
                                                                )
                                                            }
                                                        />
                                                    </td>
                                                ))}
                                                <td>
                                                    <select
                                                        aria-label={`Múi giờ bài ${index + 1}`}
                                                        value={row.timezone}
                                                        onChange={(event) =>
                                                            editRow(
                                                                index,
                                                                'timezone',
                                                                event.target.value
                                                            )
                                                        }
                                                    >
                                                        <option value="">Theo kỳ báo cáo</option>
                                                        {TIMEZONES.map((zone) => (
                                                            <option key={zone} value={zone}>
                                                                {zone === TIMEZONE
                                                                    ? 'Việt Nam (GMT+7)'
                                                                    : zone === 'Asia/Singapore'
                                                                      ? 'Singapore (GMT+8)'
                                                                      : 'UTC'}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </td>
                                                <td>
                                                    <select
                                                        aria-label={`Kiểu đo bài ${index + 1}`}
                                                        value={row.measurementType}
                                                        onChange={(event) =>
                                                            editRow(
                                                                index,
                                                                'measurementType',
                                                                event.target.value
                                                            )
                                                        }
                                                    >
                                                        <option value="period">Theo kỳ</option>
                                                        <option value="lifetime">Tích lũy</option>
                                                    </select>
                                                </td>
                                                {NUMBERS.map((key) => (
                                                    <td key={key}>
                                                        <input
                                                            type="number"
                                                            min="0"
                                                            step="1"
                                                            aria-label={`${measures[key]} bài ${index + 1}`}
                                                            value={row[key]}
                                                            onChange={(event) =>
                                                                editRow(
                                                                    index,
                                                                    key,
                                                                    event.target.value
                                                                )
                                                            }
                                                        />
                                                    </td>
                                                ))}
                                                <td>
                                                    <input
                                                        aria-label={`Nội dung bài ${index + 1}`}
                                                        value={row.text}
                                                        onChange={(event) =>
                                                            editRow(
                                                                index,
                                                                'text',
                                                                event.target.value
                                                            )
                                                        }
                                                        maxLength={1000}
                                                        placeholder="Có thể bỏ trống"
                                                    />
                                                </td>
                                                <td>
                                                    <button
                                                        className="ai-icon-button"
                                                        type="button"
                                                        aria-label={`Xóa bài ${index + 1}`}
                                                        disabled={rows.length === 1}
                                                        onClick={() => {
                                                            setRows((current) =>
                                                                current.filter(
                                                                    (_, i) => i !== index
                                                                )
                                                            );
                                                            invalidate();
                                                        }}
                                                    >
                                                        <Trash2 size={15} />
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        {canWrite && (
                            <div className="ai-actions ai-bottom-actions">
                                <Button
                                    icon={Plus}
                                    disabled={rows.length >= 30}
                                    onClick={() => {
                                        setRows((current) => [...current, emptyRow()]);
                                        invalidate();
                                    }}
                                >
                                    Thêm bài
                                </Button>
                                <span>{rows.length}/30 bài</span>
                                <Button
                                    kind="primary"
                                    disabled={!!busy || !pageId || validation.length > 0}
                                    onClick={saveImport}
                                >
                                    {busy === 'import'
                                        ? 'Đang kiểm tra…'
                                        : 'Lưu số liệu & tính KPI'}
                                </Button>
                            </div>
                        )}
                        {canWrite && validation.length > 0 && (
                            <ul className="ai-validation" aria-live="polite">
                                {validation.slice(0, 5).map((item, index) => (
                                    <li key={index}>{item}</li>
                                ))}
                            </ul>
                        )}
                        {!canWrite && (
                            <p className="ai-muted">
                                Vai trò hiện tại chỉ xem báo cáo đã lưu. Admin hoặc Manager có thể
                                nhập và yêu cầu phân tích.
                            </p>
                        )}
                    </section>
                    <div id="ai-results">
                        {currentKpis && (
                            <section className="ai-panel" aria-labelledby="ai-kpi-title">
                                <div className="ai-section-heading">
                                    <div>
                                        <p className="ai-eyebrow">02 · CHỈ SỐ DO MÁY CHỦ TÍNH</p>
                                        <h2 id="ai-kpi-title">Kết quả của các bài đã chọn</h2>
                                    </div>
                                </div>
                                <div className="ai-kpi-grid">
                                    {Object.entries(KPI_LABELS).map(([key, label]) => (
                                        <div className="ai-kpi" key={key}>
                                            <span>{label}</span>
                                            <strong>{valueLabel(currentKpis[key])}</strong>
                                            {currentKpis[key]?.reason && (
                                                <small>{currentKpis[key].reason}</small>
                                            )}
                                        </div>
                                    ))}
                                </div>
                                <p className="ai-helper">
                                    Kết quả chỉ tính trên các bài đã chọn. Một người xem nhiều bài
                                    có thể được tính nhiều lần.
                                </p>
                                {currentLimitations.length > 0 && (
                                    <ul className="ai-limitations">
                                        {currentLimitations.map((item, index) => (
                                            <li key={index}>{item}</li>
                                        ))}
                                    </ul>
                                )}
                            </section>
                        )}
                        {currentFacts?.length > 0 && <PostComparison facts={currentFacts} />}
                        {imported && canWrite && (
                            <section className="ai-panel" aria-labelledby="ai-disclosure-title">
                                <div className="ai-section-heading">
                                    <div>
                                        <p className="ai-eyebrow">03 · XÁC NHẬN GỬI AI</p>
                                        <h2 id="ai-disclosure-title">
                                            Kiểm tra dữ liệu trước khi phân tích
                                        </h2>
                                    </div>
                                </div>
                                {disclosure && <DataReview data={disclosure} />}
                                <p className="ai-helper">
                                    AI trên máy này chỉ nhận số liệu đã ẩn tên trang và mã bài viết
                                    {includeText ? ' cùng nội dung bạn đã chọn' : ''}.
                                </p>
                                {imported.aiPayloadWithText &&
                                    imported.import.rows.some((row) => row.text) && (
                                        <label className="ai-checkbox">
                                            <input
                                                type="checkbox"
                                                checked={includeText}
                                                onChange={(event) =>
                                                    setIncludeText(event.target.checked)
                                                }
                                            />
                                            Gửi nội dung của các bài đã nhập (
                                            {imported.import.rows.filter((row) => row.text).length}{' '}
                                            bài)
                                        </label>
                                    )}
                                <div className="ai-actions ai-bottom-actions">
                                    <span>
                                        {selectedPage?.name || 'Trang đã chọn'} ·{' '}
                                        {includeText ? 'Kèm nội dung bài viết' : 'Chỉ gửi số liệu'}
                                    </span>
                                    <Button
                                        kind="primary"
                                        disabled={!!busy || !aiAvailable || !disclosure}
                                        onClick={runAnalysis}
                                    >
                                        {busy === 'analysis'
                                            ? 'Đang phân tích…'
                                            : 'Yêu cầu AI phân tích'}
                                    </Button>
                                </div>
                                {!aiAvailable && (
                                    <p className="ai-helper">
                                        {aiStatusLabel}. Bạn vẫn có thể xem các chỉ số đã tính.
                                    </p>
                                )}
                                {!disclosure && (
                                    <p className="ai-alert" role="alert">
                                        Chưa thể xem dữ liệu gửi AI. Tải lại số liệu trước khi phân
                                        tích.
                                    </p>
                                )}
                            </section>
                        )}
                        {analysis && <Report analysis={analysis} onExport={exportReport} />}
                        {!currentKpis && !analysis && (
                            <div className="ai-empty">
                                Nhập số liệu theo kỳ để xem KPI và căn cứ trước khi yêu cầu AI.
                            </div>
                        )}
                    </div>
                </div>
                <aside className="ai-history ai-panel" aria-labelledby="ai-history-title">
                    <div className="ai-section-heading">
                        <div>
                            <p className="ai-eyebrow">LỊCH SỬ</p>
                            <h2 id="ai-history-title">Báo cáo đã lưu</h2>
                        </div>
                        <button
                            type="button"
                            className="ai-icon-button"
                            aria-label="Tải lại lịch sử"
                            onClick={() => loadHistory()}
                            disabled={historyLoading}
                        >
                            <RefreshCw size={16} />
                        </button>
                    </div>
                    {historyError && (
                        <p className="ai-alert" role="alert">
                            {historyError}
                        </p>
                    )}
                    {historyLoading && !history.length ? (
                        <p className="ai-muted" role="status">
                            Đang tải lịch sử…
                        </p>
                    ) : !history.length ? (
                        <p className="ai-muted">Chưa có báo cáo nào được lưu.</p>
                    ) : (
                        <>
                            <ul className="ai-history-list">
                                {history.map((item) => (
                                    <li key={item.id}>
                                        <button
                                            type="button"
                                            disabled={!!busy}
                                            onClick={() => openHistory(item.id)}
                                        >
                                            <strong>
                                                {pages.find((p) => p.pageId === item.pageId)
                                                    ?.name || 'Trang Facebook'}{' '}
                                                · {item.periodStart} – {item.periodEnd}
                                            </strong>
                                            <span>
                                                {analysisStatus(item.status)} ·{' '}
                                                {new Date(item.createdAt).toLocaleString('vi-VN')}
                                            </span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                            {history.length < historyTotal && (
                                <Button
                                    onClick={() => loadHistory(history.length)}
                                    disabled={historyLoading}
                                >
                                    Tải thêm
                                </Button>
                            )}
                        </>
                    )}
                </aside>
            </div>
        </div>
    );
}
