import { aiFeedback } from './ai-feedback.js';
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles } from 'lucide-react';
import { Button, Modal } from './components.jsx';

import { authRequest } from './Auth.jsx';

export default function WritingSuggestions({ campaign = false, context, onApply, replacing }) {
    const [open, setOpen] = useState(false);
    const [brief, setBrief] = useState({
        topic: '',
        product: '',
        audience: '',
        message: campaign ? '' : 'Thân thiện'
    });
    const [choices, setChoices] = useState([]);
    const [selected, setSelected] = useState(0);
    const [error, setError] = useState('');
    function change(key, value) {
        setBrief({ ...brief, [key]: value });
        setError('');
        setChoices([]);
    }
    const [busy, setBusy] = useState(false);
    const [model, setModel] = useState('');
    async function generate() {
        const values = Object.fromEntries(Object.entries(brief).map(([k, v]) => [k, v.trim()]));
        if (Object.values(values).some((v) => !v)) {
            setError('Hãy điền những ô còn trống để AI có thể tạo gợi ý.');
            return;
        }
        setBusy(true);
        setError('');
        try {
            const response = await authRequest('/api/ai/suggestions', {
                method: 'POST',
                body: JSON.stringify({ kind: campaign ? 'campaign' : 'post', context, ...values })
            });
            setModel(response.model);
            setChoices(response.choices);
            setSelected(0);
        } catch (cause) {
            setError(aiFeedback(cause.message, 'tạo gợi ý'));
        } finally {
            setBusy(false);
        }
    }
    const close = () => setOpen(false);
    const fields = [
        ['topic', campaign ? 'Mục tiêu' : 'Chủ đề bài viết'],
        ['product', 'Sản phẩm hoặc dịch vụ'],
        ['audience', 'Đối tượng'],
        ['message', campaign ? 'Thông điệp mong muốn' : 'Giọng văn']
    ];
    return (
        <>
            <Button
                type="button"
                kind="writing-trigger"
                icon={Sparkles}
                onClick={() => setOpen(true)}
            >
                Gợi ý nội dung bằng AI
            </Button>
            {open &&
                createPortal(
                    <Modal
                        className="writing-dialog"
                        title={campaign ? 'Gợi ý nội dung chiến dịch' : 'Gợi ý nội dung bài viết'}
                        onClose={close}
                    >
                        <div className="dialog-body">
                            <div className="writing-context">
                                <Sparkles size={18} />
                                <div>
                                    <strong>Gợi ý cho {context}</strong>
                                    <p>
                                        AI trên máy này dùng thông tin bạn nhập bên dưới. Bạn có thể
                                        chỉnh sửa gợi ý trước khi dùng.
                                    </p>
                                </div>
                            </div>
                            <div className="writing-layout">
                                <section>
                                    <h3>01 · Mô tả yêu cầu</h3>
                                    {fields.map(([key, label]) => (
                                        <label key={key}>
                                            {label}
                                            {!campaign && key === 'message' ? (
                                                <select
                                                    disabled={busy}
                                                    value={brief[key]}
                                                    onChange={(e) => change(key, e.target.value)}
                                                >
                                                    {['Thân thiện', 'Trang trọng', 'Sôi nổi'].map(
                                                        (t) => (
                                                            <option key={t}>{t}</option>
                                                        )
                                                    )}
                                                </select>
                                            ) : (
                                                <input
                                                    disabled={busy}
                                                    value={brief[key]}
                                                    maxLength={100}
                                                    onChange={(e) => change(key, e.target.value)}
                                                />
                                            )}
                                        </label>
                                    ))}
                                    {error && (
                                        <p className="form-error" role="alert">
                                            {error}
                                        </p>
                                    )}
                                    <Button
                                        type="button"
                                        icon={Sparkles}
                                        disabled={busy}
                                        onClick={generate}
                                    >
                                        {busy ? 'Đang tạo gợi ý…' : 'Tạo gợi ý'}
                                    </Button>
                                </section>
                                <section>
                                    <h3>
                                        02 · Chọn phương án{' '}
                                        {model && choices.length > 0 && <small> · {model}</small>}
                                    </h3>
                                    {!choices.length && (
                                        <p className="writing-placeholder">
                                            Nhập mô tả rồi chọn “Tạo gợi ý” để so sánh các gợi ý.
                                        </p>
                                    )}
                                    {choices.map((choice, i) => (
                                        <label className="writing-choice" key={i}>
                                            <input
                                                type="radio"
                                                name="suggestion"
                                                checked={selected === i}
                                                onChange={() => setSelected(i)}
                                            />
                                            <span>
                                                <strong>{choice.title}</strong>
                                                {choice.text}
                                            </span>
                                        </label>
                                    ))}
                                </section>
                            </div>
                            <div className="dialog-footer">
                                <small>
                                    {replacing
                                        ? campaign
                                            ? 'Sẽ thay tên và nội dung chiến dịch hiện tại.'
                                            : 'Sẽ thay nội dung bài viết chính.'
                                        : 'Bạn có thể chỉnh sửa trước khi lưu.'}
                                </small>
                                <Button type="button" onClick={close}>
                                    Hủy
                                </Button>
                                <Button
                                    type="button"
                                    kind="primary"
                                    disabled={busy || !choices.length}
                                    onClick={() => {
                                        onApply(choices[selected]);
                                        close();
                                    }}
                                >
                                    {campaign ? 'Dùng nội dung này' : 'Đưa vào bài viết'}
                                </Button>
                            </div>
                        </div>
                    </Modal>,
                    document.body
                )}
        </>
    );
}
