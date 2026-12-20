export function aiFeedback(message, action = 'phân tích') {
    if (/quá thời gian|timeout/i.test(message))
        return action === 'tạo gợi ý'
            ? 'AI đang phản hồi chậm. Nội dung bạn nhập vẫn còn. Hãy thử lại sau ít phút.'
            : 'AI đang phản hồi chậm. Bạn có thể xem số liệu và thử phân tích lại sau ít phút.';
    if (/hạn mức|hết lượt/i.test(message))
        return 'Bạn đã dùng hết lượt AI hôm nay. Hãy thử lại vào ngày mai.';
    if (/không có quyền|Admin|Manager/i.test(message))
        return 'Bạn chưa có quyền thực hiện thao tác này. Hãy liên hệ người quản lý.';
    if (/đăng nhập|phiên|csrf/i.test(message)) return 'Hãy đăng nhập lại rồi thử lại.';
    if (/trùng|chồng kỳ/i.test(message))
        return 'Một bài viết đã có số liệu trong khoảng thời gian này. Hãy kiểm tra các ngày đã nhập trước khi lưu lại.';
    if (/đang chạy/i.test(message))
        return 'AI đang phân tích các bài này. Hãy xem lại lịch sử báo cáo sau ít phút.';
    if (/vượt giới hạn|quá dài/i.test(message))
        return 'Nội dung quá dài. Hãy rút gọn phần mô tả hoặc chọn ít bài hơn.';
    if (/chưa chạy|cấu hình|migration|postgres|chưa có mô hình/i.test(message))
        return 'Tính năng này tạm thời chưa sẵn sàng. Hãy liên hệ người quản lý nếu cần hỗ trợ.';
    if (/fetch|network|kết nối/i.test(message))
        return 'Không thể kết nối. Hãy kiểm tra mạng rồi thử lại.';
    return 'Chưa thể ' + action + '. Hãy thử lại sau ít phút.';
}
