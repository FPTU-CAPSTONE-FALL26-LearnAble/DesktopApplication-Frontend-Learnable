# LearnAble — Biên soạn, kiểm duyệt và học với học liệu có hỗ trợ tiếp cận

Status: ready-for-agent
Date: 2026-11-08
Type: feature-spec
Scope: LearnAble Web và backend; quản trị dịch vụ/trường, biên soạn, kiểm duyệt và học liệu
Baseline: Q1–Q28 được chấp thuận; Q29 được xác nhận trong cuộc trao đổi; hướng kiểm thử API được xác nhận ngày 2026-11-08.

## Problem Statement

Sinh viên khiếm thị không thể học đầy đủ chỉ bằng việc mở PDF hoặc slide rồi phóng to hay đọc văn bản trích xuất. Tài liệu có thể thiếu thứ tự đọc, cấu trúc tiêu đề, tiêu đề bảng, bản chép lời audio và mô tả ý nghĩa sơ đồ. Mã PlantUML hoặc một ảnh sơ đồ riêng lẻ chưa giải thích được thành phần, quan hệ và ký hiệu cho người không nhìn thấy.

Giảng viên cần chuyển học liệu thành bài học tiếp cận được, kiểm tra bản nháp OCR và chịu trách nhiệm về tính đúng, đủ của nội dung. Khi nhiều giảng viên cùng dạy một môn, trường cần kho học liệu chung và quyền duyệt theo khoa, thay vì quyền xuất bản mặc định cho mọi giảng viên.

Sinh viên cần biết mình đang học phiên bản nào, tiếp tục đúng vị trí, báo lỗi đúng phần và hỏi chatbot dựa trên nội dung đã được duyệt mà mình được phép truy cập. Việc chỉnh sửa, ngừng xuất bản hoặc thu hồi quyền phải được áp dụng nhất quán cho giao diện đọc, tệp, audio và chatbot.

## Solution

Xây dựng kho bài học chung theo môn trong từng trường, theo cấu trúc University → Department → Subject → Topic → Lesson → ordered Content Blocks. Trong giao diện tiếng Việt, Department là khoa, Topic là chương/chủ đề và Lesson là bài học. Không tạo thêm một tầng Chapter và Topic riêng biệt.

Bài học có tiêu đề, mục tiêu học và các khối văn bản, audio, bảng, sơ đồ, code có thứ tự. Đây là nội dung học chính; PDF/slides là nguồn hoặc tệp đính kèm. Kiến thức bắt buộc phải được thể hiện trong bài học tiếp cận được.

Admin của bên cung cấp dịch vụ quản lý trường và cấp Staff. Staff quản lý dữ liệu, tài khoản và phân công trong trường mình. Lecturer biên soạn theo môn được phân công; Lecturer được Staff cấp quyền duyệt theo Department được duyệt, xuất bản và ngừng xuất bản mọi bài trong các môn thuộc Department đó. Student chỉ học các môn được cấp quyền.

Bản nháp được kiểm tra trước khi gửi duyệt. Bản gửi duyệt được cố định; một người có quyền duyệt chấp thuận là đủ. Bài đã xuất bản có phiên bản bất biến; thay đổi tạo bản nháp kế tiếp. Sinh viên tiếp tục học bản hiện hành đến khi bản mới được xuất bản.

## User Stories

1. As an Admin, I want to quản lý các trường sử dụng LearnAble, so that tôi có thể cung cấp dịch vụ cho từng trường với ranh giới dữ liệu rõ ràng.
2. As an Admin, I want to cấp tài khoản Staff gắn với một trường, so that trường có người quản trị riêng.
3. As an Admin, I want to cấp nhiều tài khoản Staff cho cùng một trường, so that trường có thể phân công công việc quản trị.
4. As a Staff member, I want to chỉ quản lý dữ liệu trường mình, so that tôi không truy cập hoặc sửa dữ liệu của trường khác.
5. As a Staff member, I want to tạo tài khoản Lecturer và Student theo yêu cầu của trường, so that đúng người có thể dạy và học.
6. As a Staff member, I want to quản lý Department và Subject trong trường, so that học liệu được tổ chức theo đơn vị phụ trách.
7. As a Staff member, I want to gán mỗi môn cho một Department quản lý, so that quyền duyệt được xác định rõ.
8. As a Staff member, I want to quản lý phân công Lecturer vào Department và Subject, so that quyền chuyên môn phản ánh phân công của trường.
9. As a Staff member, I want to cấp quyền duyệt cho một hoặc nhiều Lecturer trong Department, so that các môn trong khoa có người kiểm duyệt.
10. As a Staff member, I want to thu hồi quyền duyệt mà giữ lịch sử quyết định, so that thay đổi nhân sự không làm mất trách nhiệm giải trình.
11. As a Staff member, I want to tránh để Department đang dùng kho học liệu không còn người duyệt, so that các bài gửi duyệt luôn có người xử lý.
12. As a Staff member, I want to gán quyền học theo Subject cho Student, so that sinh viên chỉ truy cập môn phù hợp.
13. As a Lecturer, I want to xem kho chung của các môn mình được phân công, so that tôi tái sử dụng được nội dung của môn thay vì tạo bản riêng cho từng lớp.
14. As a Lecturer, I want to tổ chức bài học theo Topic, so that sinh viên theo dõi nội dung theo chương/chủ đề.
15. As a Lecturer, I want to tạo bài có tiêu đề và mục tiêu học, so that sinh viên hiểu nội dung và kết quả mong đợi.
16. As a Lecturer, I want to thêm và sửa các khối văn bản có cấu trúc, so that nội dung có thể đọc và điều hướng bằng trình đọc màn hình.
17. As a Lecturer, I want to thêm audio kèm bản chép lời, so that người học có thể lựa chọn nghe hoặc đọc.
18. As a Lecturer, I want to biên soạn bảng có tiêu đề hàng/cột phù hợp, so that sinh viên hiểu ý nghĩa từng ô khi điều hướng.
19. As a Lecturer, I want to đưa hình hoặc PlantUML vào khối sơ đồ, so that tôi có thể trình bày nội dung mô hình hóa.
20. As a Lecturer, I want to mô tả tổng quan, thành phần và quan hệ của sơ đồ, so that sinh viên không nhìn thấy vẫn hiểu cấu trúc và ý nghĩa.
21. As a Lecturer, I want to giải thích các ký hiệu sơ đồ trong bài, so that sinh viên hiểu kiến thức mô hình hóa thay vì chỉ nghe mã nguồn.
22. As a Lecturer, I want to thêm khối code có ngôn ngữ và phần giải thích, so that sinh viên đọc được ví dụ lập trình.
23. As a Lecturer, I want to thêm, sửa, xóa và đổi thứ tự các khối bằng bàn phím, so that tôi không phụ thuộc vào chuột hoặc kéo thả.
24. As a Lecturer, I want to xem trước bài theo giao diện Student, so that tôi kiểm tra trải nghiệm đọc trước khi gửi duyệt.
25. As a Lecturer, I want to đính kèm PDF/slides làm nguồn tham khảo, so that tài liệu gốc vẫn được bảo toàn.
26. As a Lecturer, I want to tạo bản nháp bằng OCR và thấy phần cần kiểm tra, so that tôi giảm công nhập liệu nhưng vẫn kiểm soát nội dung.
27. As a Lecturer, I want to sửa OCR và bổ sung mô tả sơ đồ hoặc tiêu đề bảng, so that nội dung được kiểm chứng trước khi xuất bản.
28. As a Lecturer, I want to soạn thủ công khi OCR thất bại, so that lỗi xử lý tài liệu không ngăn tôi tạo bài học.
29. As a Lecturer, I want to gửi một bài học cụ thể để duyệt, so that người duyệt có thể xử lý từng đơn vị nội dung.
30. As a Lecturer, I want to nhận phản hồi yêu cầu chỉnh sửa, so that tôi biết cần sửa nội dung nào.
31. As a Lecturer, I want to rút bản chờ duyệt về nháp trước khi sửa, so that nội dung người duyệt đang kiểm tra không bị thay đổi âm thầm.
32. As a Lecturer with Department approval permission, I want to thấy danh sách bài chờ duyệt của mọi môn trong khoa, so that công việc duyệt được chia sẻ giữa những người có quyền.
33. As a Lecturer with Department approval permission, I want to duyệt bài ở môn tôi không được phân công biên soạn nhưng thuộc khoa, so that quyền duyệt thực sự bao phủ toàn khoa.
34. As a Lecturer with Department approval permission, I want to trả bài kèm lý do, so that tác giả có hướng chỉnh sửa cụ thể.
35. As a Lecturer with Department approval permission, I want to xuất bản sau khi xác nhận đã kiểm tra nội dung, so that quyết định chuyên môn có người chịu trách nhiệm.
36. As a Lecturer with Department approval permission, I want to tự duyệt bài do mình soạn khi có quyền tương ứng, so that tôi hoàn thành được cả hai nhiệm vụ được giao.
37. As a Lecturer with Department approval permission, I want to được báo xung đột khi một người khác đã xử lý cùng bản gửi, so that quyết định đã hoàn tất không bị ghi đè.
38. As a Lecturer, I want to thấy lỗi thiếu thông tin trước khi xuất bản, so that tôi có thể bổ sung nội dung bắt buộc.
39. As a Lecturer, I want to sửa bài đã xuất bản trong bản nháp kế tiếp, so that sinh viên vẫn học ổn định trên bản hiện hành.
40. As a Lecturer, I want to biết audio và dữ liệu xử lý thuộc phiên bản nào, so that tôi không gắn nội dung cũ vào bản sửa.
41. As a Lecturer, I want to thử lại việc tạo TTS khi thất bại, so that sinh viên có thể sử dụng audio khi xử lý hoàn tất.
42. As a Lecturer, I want to gửi yêu cầu ngừng xuất bản bài, so that người có quyền duyệt có thể xử lý nội dung không còn phù hợp.
43. As a Lecturer with Department approval permission, I want to ngừng xuất bản kèm lý do, so that học liệu có vấn đề ngừng được sử dụng và vẫn có lịch sử.
44. As a Student, I want to thấy bài đã xuất bản của các môn được cấp quyền, so that tôi học đúng nội dung của mình.
45. As a Student, I want to đọc bài đầy đủ mà không bắt buộc mở PDF/slides, so that tài liệu nguồn không trở thành rào cản tiếp cận.
46. As a Student, I want to điều hướng bài và từng khối bằng bàn phím và trình đọc màn hình, so that tôi có thể tự học khi không nhìn thấy màn hình.
47. As a Student with low vision, I want to phóng to, dùng tương phản phù hợp và nhận biết focus, so that tôi tận dụng được thị lực còn lại.
48. As a Student, I want to đọc bảng với ngữ cảnh tiêu đề hàng/cột, so that tôi hiểu dữ liệu đang được đọc.
49. As a Student, I want to lần lượt đọc tổng quan, thành phần và quan hệ sơ đồ, so that tôi hiểu sơ đồ theo cấu trúc.
50. As a Student, I want to đọc, điều hướng và sao chép code bằng bàn phím, so that tôi có thể học ví dụ lập trình.
51. As a Student, I want to đọc bản chép lời của audio, so that tôi vẫn tiếp cận nội dung khi không nghe được hoặc không muốn nghe.
52. As a Student, I want to điều khiển phát/dừng, tìm vị trí và tốc độ audio/TTS phù hợp, so that tôi học theo nhịp cá nhân.
53. As a Student, I want to ứng dụng không tự phát thêm âm thanh khi tôi đang nghe, so that các nguồn âm thanh trong ứng dụng không chồng nhau.
54. As a Student, I want to thấy trạng thái TTS chưa sẵn sàng và vẫn đọc văn bản, so that lỗi audio không chặn việc học.
55. As a Student, I want to tiếp tục từ bài và vị trí đã lưu, so that tôi không phải tìm lại phần đang học.
56. As a Student, I want to tự đánh dấu đã học, so that tiến độ phản ánh xác nhận của tôi thay vì thời gian mở trang.
57. As a Student, I want to được thông báo khi bài có phiên bản mới và giữ lịch sử hoàn thành bản cũ, so that tôi biết cần xem nội dung cập nhật.
58. As a Student, I want to báo lỗi đọc sai, mô tả khó hiểu hoặc nội dung sai tại từng khối, so that giảng viên biết đúng phần cần xử lý.
59. As a Lecturer, I want to nhận báo lỗi gắn với bài, phiên bản và khối, so that tôi tái hiện và sửa đúng nội dung sinh viên đã gặp.
60. As a Student, I want to hỏi chatbot dựa trên học liệu đã xuất bản của môn được phép truy cập, so that câu trả lời phù hợp với nội dung học của mình.
61. As a Student, I want to câu trả lời dẫn nguồn bài học, phiên bản và phần nội dung liên quan, so that tôi kiểm tra được căn cứ trả lời.
62. As a Student, I want to chatbot chỉ dùng phiên bản hiện hành cho câu trả lời mới, so that tôi không nhận nội dung đã bị thay thế.
63. As a Student, I want to nguồn cũ trong lịch sử chat hiển thị không còn khả dụng khi bị ngừng xuất bản, so that tôi hiểu vì sao không mở được nguồn đó.
64. As a Lecturer with Department approval permission, I want to nội dung ngừng xuất bản bị loại khỏi câu trả lời mới ngay, so that độ trễ cập nhật chỉ mục không tiếp tục phát tán nội dung đã thu hồi.
65. As a Staff member, I want to lịch sử tác giả, người duyệt, thời điểm và phiên bản được giữ lại khi thay đổi phân công, so that trường truy vết được trách nhiệm nội dung.

## Implementation Decisions

### 1. Thuật ngữ, hiện trạng và ranh giới module

- Dùng University, Department, Subject, Topic và LecturerProfile theo domain hiện có. Không tạo thực thể Faculty song song với Department. Glossary hiện có chủ yếu nói về thi; Lesson, LessonVersion, ContentBlock và Department approval assignment là các khái niệm mới được định nghĩa trong spec này.
- Tính năng học và biên soạn nằm trên web; backend giữ kiến trúc API → Services → Repositories, JWT, hợp đồng ApiResponse và PostgreSQL/Npgsql hiện tại. Không thêm CQRS, MediatR hoặc kiến trúc nhiều lớp mới.
- Mở rộng các miền quản trị trường/phân công, học liệu, audio/xử lý nội dung, phản hồi/tiến độ và truy xuất chatbot. Tận dụng luồng upload, kho tệp và test infrastructure hiện có; không xây hệ thống lưu tệp thứ hai.
- Staff đã tồn tại trong enum vai trò backend; đây là việc căn chỉnh quyền và luồng, không mặc định cần thêm role mới. Examiner của nghiệp vụ thi vẫn tồn tại và không được nhận quyền học liệu chỉ vì có tài khoản.
- Hiện LearningMaterial thiên về một tệp có OCR text, trạng thái xuất bản và Revision. Revision đang hỗ trợ thay đổi/concurrency, chưa phải lịch sử nội dung LessonVersion bất biến. Không coi một concurrency token là phiên bản xuất bản.
- Giao diện kho hiện lọc theo người upload; cần hỗ trợ kho chung theo Subject và danh sách duyệt theo Department, thay vì chỉ hiển thị học liệu do chính mình tải lên.
- Tái sử dụng primitive và quy tắc accessibility hiện tại; composition đặc thù web ở miền tính năng. Không đưa quyền actor, route hay API vào primitive dùng chung với desktop.
- Các ADR đã đọc về quyền điều khiển môi trường thi desktop không bị thay thế bởi spec học liệu. Không thay đổi lockdown, chấm thi hoặc quyền kết thúc attempt.

### 2. Phân quyền và cách ly dữ liệu

- Admin thuộc nhà cung cấp dịch vụ; quản lý trường và cấp Staff. Admin không mặc định có quyền chuyên môn biên soạn/duyệt. Staff chỉ quản lý một University; một University có thể có nhiều Staff.
- Staff tạo Lecturer/Student, quản lý Department/Subject, phân công Lecturer và gán quyền học Subject cho Student trong trường mình. Staff không mặc định có quyền duyệt.
- Mỗi Subject thuộc một Department quản lý trong phạm vi này. Dữ liệu cũ chưa có Department phải được Staff căn chỉnh trước khi dùng luồng duyệt theo khoa.
- Quyền biên soạn dựa trên phân công Lecturer–Subject. Quyền duyệt dựa trên phân công Lecturer–Department có capability duyệt, không phải isModerator toàn tài khoản hoặc isResponsible theo Subject. Số người duyệt của một khoa là một hoặc nhiều; không có quy định đúng một người phụ trách môn nữa.
- Quyền duyệt cho phép xem bản nháp, quyết định duyệt/xuất bản và ngừng xuất bản của mọi môn trong Department; không tự cấp quyền sửa nội dung môn chưa được phân công biên soạn.
- Mỗi lệnh phải kiểm tra actor hiện hành, University, phân công/capability, Subject và trạng thái đối tượng ở server. Không dựa vào việc UI ẩn nút hoặc ID do client gửi. Thu hồi quyền ngăn hành động mới, giữ nguyên lịch sử và bài đã xuất bản.
- Không cho thao tác quản lý phân công làm Department đang sử dụng kho học liệu mất người duyệt cuối cùng; phải chuyển hoặc bổ sung người duyệt trước.
- Student chỉ đọc bài đã xuất bản trong các Subject được cấp quyền của trường mình. Áp dụng cùng chính sách cho danh sách, chi tiết, tệp, audio, tiến độ và chatbot; không chỉ chặn ở trang danh sách.

### 3. Dữ liệu bài học và media

- Bổ sung khái niệm Lesson có định danh ổn định, Topic/Subject, tác giả và con trỏ bản hiện hành; LessonVersion chứa snapshot nội dung, số/định danh phiên bản, trạng thái, dấu vết gửi/duyệt/xuất bản và token chống ghi đè.
- ContentBlock thuộc một LessonVersion, có loại, thứ tự và dữ liệu tương ứng. Giữ định danh đủ để phản hồi, trích dẫn và vị trí học xác định đúng khối trong đúng phiên bản.
- Mỗi bài bắt buộc có tiêu đề, mục tiêu học và nội dung học. Cho phép nháp chưa hoàn chỉnh; kiểm tra đầy đủ trước xuất bản.
- Text có ngữ nghĩa tiêu đề, đoạn, danh sách và thứ tự đọc. Audio có media tham chiếu và bản chép lời đã kiểm tra. Table có tiêu đề hàng/cột phù hợp với cấu trúc. Diagram có hình hoặc PlantUML và phần tổng quan/thành phần/quan hệ. Code có ngôn ngữ, mã nguồn và giải thích.
- Bảng chỉ gồm bảng đơn giản; không ô gộp, không lồng bảng. Diagram chưa có trình vẽ kéo thả. Mô tả bằng lời phải giải thích ý nghĩa ký hiệu cần học; không dùng PlantUML làm bản thay thế duy nhất cho mô tả.
- Tệp nguồn/đính kèm và audio phải gắn đúng bài/phiên bản. Tận dụng kho media hiện có; yêu cầu này không kéo theo việc chuyển toàn bộ audio thi sang mô hình Media mới.
- Bảo toàn nội dung xuất bản và liên kết media khi sửa bản kế tiếp. Bản xuất bản cũ giữ cho lịch sử, không tiếp tục là nội dung đọc hiện hành chỉ vì còn bản ghi hoặc URL.

### 4. Hợp đồng hành vi và vòng đời

| Hành động | Actor được phép | Điều kiện và kết quả bên ngoài |
| --- | --- | --- |
| Tạo/sửa nháp, tổ chức Topic và khối | Lecturer được phân công Subject | Đúng trường/môn; không ghi đè snapshot chờ duyệt hoặc đã xuất bản |
| Gửi duyệt | Lecturer được phân công Subject | Cố định nội dung bản gửi; thêm vào hàng chờ Department |
| Rút về nháp | Lecturer được phân công Subject | Bản gửi chưa có quyết định; vô hiệu hóa bản gửi cũ trước khi cho sửa |
| Yêu cầu chỉnh sửa | Lecturer có quyền duyệt Department | Đúng bản đang chờ; bắt buộc có lý do; trả về tác giả để sửa/gửi lại |
| Xuất bản | Lecturer có quyền duyệt Department | Kiểm tra thông tin bắt buộc và xác nhận chuyên môn; ghi người/thời điểm/bản đã duyệt |
| Sửa bài đã xuất bản | Lecturer được phân công Subject | Tạo nháp kế tiếp; giữ bản hiện hành cho Student |
| Yêu cầu ngừng xuất bản | Lecturer được phân công Subject | Gắn lý do/yêu cầu với bài để người duyệt xử lý; không tự thu hồi |
| Ngừng xuất bản | Lecturer có quyền duyệt Department | Bắt buộc lý do; chặn quyền đọc và nguồn chatbot cho câu trả lời mới |
| Đọc/hỏi chatbot/lưu tiến độ/báo lỗi | Student có quyền Subject | Chỉ nội dung phù hợp với quyền và trạng thái hiện hành |

- Trạng thái nghiệp vụ gồm Draft, PendingReview, ChangesRequested, Published và Unpublished. Rút duyệt là hành động đưa về Draft; xuất bản bản mới khiến bản cũ trở thành bản lịch sử, không làm mất lịch sử đã xuất bản.
- Quyết định duyệt theo từng LessonVersion, không duyệt cả môn một lần. Một người duyệt là đủ. Người duyệt có thể là tác giả nếu có cả quyền soạn và duyệt phù hợp; vẫn phải kiểm tra và xác nhận.
- Kiểm tra xuất bản tối thiểu: tiêu đề, mục tiêu, nội dung bài; transcript audio; header bảng phù hợp; tổng quan/thành phần/quan hệ sơ đồ; thông tin khối code. Giảng viên kiểm chứng nội dung, hệ thống không tuyên bố tự xác minh tính đúng chuyên môn.
- Rút duyệt, trả sửa, xuất bản và ngừng xuất bản phải có kiểm tra trạng thái/token. Hai người duyệt đồng thời không được ghi đè quyết định đã hoàn tất. Dùng xung đột theo hợp đồng API hiện có để yêu cầu tải lại; không âm thầm áp dụng last-write-wins.
- API trả trạng thái, phiên bản, capability theo người gọi và lỗi có ý nghĩa để UI phục hồi. Không lộ nháp, metadata, tệp hoặc nội dung trường khác qua thông báo lỗi. Giữ quy ước xác thực, phân quyền, không tìm thấy và xung đột hiện có; không đóng băng tên endpoint mới trong spec này.
- Bản từng xuất bản không được xóa vĩnh viễn qua thao tác xóa thông thường. Phản hồi của Student không tự sửa bài hoặc tự ngừng xuất bản.

### 5. OCR, TTS và trình biên soạn

- OCR tạo nháp, hiển thị tiến trình/lỗi và phần cần kiểm tra; không tự duyệt hoặc xuất bản. Không cam kết tự chuyển chính xác mọi bảng, sơ đồ hay code. Giảng viên kiểm tra/sửa và bổ sung ngữ nghĩa trước khi gửi duyệt.
- OCR lỗi vẫn cho phép soạn tay. Thử lại xử lý không được sửa snapshot chờ duyệt/đã xuất bản hoặc gắn kết quả sang phiên bản khác.
- Tách audio do giảng viên cung cấp với TTS tạo từ văn bản. Điều khiển audio/TTS có phát/dừng, tìm vị trí và tốc độ phù hợp với nội dung học.
- TTS lỗi cho phép thử lại và không chặn xuất bản nếu văn bản/mô tả tiếp cận đã đủ. Hiển thị audio chưa sẵn sàng; không xóa khả năng đọc bằng trình đọc màn hình.
- Nội dung audio hoặc TTS không được công khai qua luồng khác trước khi bài được xuất bản và người gọi có quyền. Kết quả xử lý phải gắn đúng phiên bản; xử lý nền và xuất bản là hai trạng thái độc lập.
- Trình biên soạn hỗ trợ bàn phím cho thêm/sửa/xóa/đổi thứ tự khối; có nút lên/xuống, không phụ thuộc kéo thả. Preview hiển thị như Student nhưng chỉ người có quyền xem nháp được truy cập.
- Tuân thủ quy tắc UI hiện có: focus rõ, label thực, lỗi bằng chữ, trạng thái không chỉ bằng màu, điều khiển có vùng tương tác tối thiểu 44×44 CSS pixel. Phóng to/tương phản phải dùng được đồng thời với cấu trúc ngữ nghĩa.

### 6. Đọc bài, tiến độ và báo lỗi

- Student điều hướng theo môn, Topic, bài, phần và khối bằng bàn phím. Bảng thông báo đúng header/ngữ cảnh; sơ đồ cho đọc tổng quan rồi thành phần/quan hệ; code cho đọc/điều hướng/sao chép.
- Không yêu cầu mở PDF/slides để lấy kiến thức bắt buộc. Tệp đính kèm phải chịu cùng quyền truy cập như bài học.
- Không tự phát thêm audio/TTS trong ứng dụng khi Student đã chủ động nghe một nguồn. Không hứa ứng dụng có thể tự tắt hay kiểm soát giọng của NVDA; giữ tương tác dự đoán được để Student điều khiển trình đọc màn hình.
- Lưu vị trí tiếp tục theo Student, bài, phiên bản và phần/khối phù hợp. Student chủ động đánh dấu đã học; lượt xem, thời gian mở và nghe hết không tự chứng minh hoàn thành hoặc hiểu bài.
- Xuất bản bản mới thông báo cập nhật, giữ lịch sử đã học bản cũ. Không tự gắn trạng thái đã học của bản cũ cho bản mới. Nếu vị trí cũ không còn tương ứng, thông báo và đưa về đầu bài mới thay vì nhảy nhầm nội dung.
- Báo lỗi gồm loại đọc sai/mô tả khó hiểu/nội dung sai hoặc phản hồi tự nhập, kèm LessonVersion và khối. Hiển thị cho Lecturer được phân công và người duyệt Department; không sửa nội dung tự động.
- Ngừng xuất bản chặn mở lại nội dung hiện hành và quyền lấy tệp/audio mới; không tuyên bố có thể thu hồi dữ liệu người dùng đã tải hoặc đã nghe. Lịch sử học vẫn được giữ.

### 7. Chatbot và truy xuất nội dung

- Chỉ index nội dung đã xuất bản. Phạm vi trả lời là Subject được chọn mà Student có quyền, trong đúng University, với LessonVersion hiện hành còn xuất bản.
- Kiểm tra quyền và trạng thái tại thời điểm truy xuất/trước khi đưa ngữ cảnh vào câu trả lời, không chỉ khi tạo embedding. Kết quả từ chỉ mục hoặc cache cũ không được dùng nếu quyền/trạng thái/phiên bản không còn hợp lệ. Không phát nội dung truy xuất đã bị thu hồi trong câu trả lời mới sau khi thao tác ngừng xuất bản hoàn tất.
- Chunk/trích dẫn gắn bài, phiên bản và khối/phần liên quan. Khi bản mới được xuất bản, câu trả lời mới không dùng bản cũ; nếu chỉ mục mới chưa sẵn sàng, thông báo thiếu nguồn thay vì dùng nháp hoặc bản cũ làm fallback.
- Lịch sử chat được giữ. Trích dẫn tới nguồn bị ngừng xuất bản hoặc không còn quyền mở hiển thị không khả dụng; lịch sử câu trả lời không bị hiểu nhầm là nội dung mới được hệ thống xác nhận.
- Giữ BR-16: chatbot không hoạt động trong lúc thi. Không thay đổi chính sách kỳ thi qua tính năng học liệu.

### 8. Căn chỉnh SRS và dữ liệu hiện có

- Cập nhật BR-02 và ma trận quyền để phân biệt Admin dịch vụ với Staff của trường; không xóa actor Examiner trong phần thi.
- Cập nhật UC-26 và UC-30 từ Topic/tệp upload sang bài học theo khối, phân công biên soạn và duyệt theo Department. Quyền publish Lecturer chung trong luồng cũ phải bị thay bằng kiểm tra capability phù hợp; không để endpoint cũ trở thành đường bỏ qua duyệt.
- Mở rộng UC-19/20 cho reader theo khối và hai loại audio; UC-24/BR-16 cho quyền học và nguồn theo phiên bản; UC-25 cho báo lỗi theo khối; UC-31 cho xử lý audio đúng phiên bản. Căn chỉnh các màn hình quản lý/preview liên quan.
- Tách yêu cầu thời gian OCR/TTS cũ khỏi thời gian người kiểm tra và duyệt. Spec này không cam kết SLA mới hoặc xuất bản trong năm phút.
- Dữ liệu/tệp đã có phải được bảo toàn khi triển khai chuyển đổi. Kiểm kê mapping Department, quyền học, người duyệt và mức độ tiếp cận; không tự coi OCR/tệp cũ là bài học tiếp cận đã được duyệt. Kế hoạch chuyển đổi phải nêu cách giữ liên kết/định danh và xử lý tài liệu chưa đủ điều kiện trước khi áp dụng production; không tự chạy migration khi chỉ kiểm chứng.

## Testing Decisions

### Ranh giới kiểm thử đã xác nhận

- Người dùng đã đồng ý dùng API làm ranh giới kiểm thử nghiệp vụ chính: xác thực/phân quyền, gửi duyệt, xuất bản, phiên bản, quyền đọc và truy xuất chatbot. Tận dụng test host, JWT, fixture và kiểm thử HTTP hiện có; không tạo mock cho từng tầng nội bộ.
- Test tốt xác nhận điều người dùng/consumer quan sát được: phản hồi API, nội dung nhìn thấy, việc truy cập bị từ chối, phiên bản được trả về và nguồn được dùng trong câu trả lời. Không khẳng định cấu trúc private, số lần gọi repository hoặc snapshot DOM toàn trang.
- Dùng kiểm thử tích hợp PostgreSQL cho transaction/concurrency/constraint quan trọng mà bộ nhớ không thể chứng minh. Dùng môi trường disposable được chỉ định; không apply migration vào dữ liệu thật để thử.
- Dùng test tương tác web cho hành vi bàn phím, thông báo, lỗi, preview và điều khiển media. Kiểm tra thực tế Windows + Chrome + NVDA là tiêu chí nghiệm thu bắt buộc, bổ sung chứ không được thay bằng axe.

### Prior art đã kiểm tra

- MaterialApiTests có HTTP test cho CRUD/publish/read, phân quyền reader, tài liệu trường khác, validation, lỗi storage và trạng thái phản hồi. Mở rộng theo nghiệp vụ mới; test cũ cho phép publish bằng Lecturer nói chung phải được thay theo baseline.
- StaffAdminAuthorizationTests và UniversityIsolationTests cung cấp mẫu kiểm tra vai trò và cách ly University. TopicServiceTests, SubjectServiceTests và DepartmentServiceTests hỗ trợ regression đối với danh mục hiện có.
- LearningMaterialServiceTests và AudioApiTests là mẫu cho tệp/audio và lỗi xử lý. Không lấy việc có field trạng thái OCR/indexing làm bằng chứng pipeline hoàn chỉnh đã tồn tại.
- Bộ test giao diện lecturer hiện dùng React Testing Library, user-event, QueryClient và kiểm tra axe cho trang kho/upload. Tái sử dụng mẫu đó, thay kỳ vọng chỉ thấy tài liệu của chính người upload bằng quyền kho chung được chốt.

### Ma trận nghiệm thu

| ID | Tình huống | Kết quả phải quan sát được |
| --- | --- | --- |
| AC-01 | Admin tạo Staff; Staff tạo Lecturer/Student | Đúng phạm vi trường; Staff không tạo quyền quản trị dịch vụ hoặc tự nhận quyền duyệt |
| AC-02 | Staff/giảng viên/sinh viên dùng ID của trường khác qua list/detail/file/audio/mutation | Không lộ nội dung/metadata hoặc thực hiện thay đổi |
| AC-03 | Lecturer soạn môn được giao và môn không được giao | Cho phép đúng môn; từ chối môn ngoài phân công, kể cả cùng khoa |
| AC-04 | Người duyệt duyệt hai môn cùng khoa và một môn khoa khác | Hai môn cùng khoa được duyệt dù không được giao soạn; khoa khác bị từ chối |
| AC-05 | Người duyệt thử sửa bài môn không được giao soạn | Không được sửa chỉ nhờ capability duyệt |
| AC-06 | Thu hồi quyền người duyệt cuối cùng của khoa đang dùng kho | Bị chặn cho đến khi có người thay; lịch sử/bài xuất bản không mất |
| AC-07 | Student có/không có quyền Subject đọc cùng bài | Chỉ Student đúng quyền đọc được; nháp không lộ qua đường phụ |
| AC-08 | Tạo đủ năm loại khối, sắp thứ tự và preview | Thứ tự/ý nghĩa được giữ khi đọc; preview chỉ mở cho người được phép |
| AC-09 | Xuất bản thiếu title/objective/transcript/header/mô tả sơ đồ/thông tin code | Lỗi chỉ rõ vị trí cần sửa; không xuất bản một phần |
| AC-10 | OCR lỗi hoặc trích xuất sai | Nháp không tự xuất bản; tác giả vẫn soạn tay và sửa được |
| AC-11 | TTS lỗi rồi thử lại | Văn bản vẫn đọc được; trạng thái audio rõ; kết quả gắn đúng phiên bản |
| AC-12 | Sửa bản PendingReview hoặc Published trực tiếp | Bị từ chối; phải rút duyệt hoặc tạo nháp kế tiếp |
| AC-13 | Trả sửa, sửa rồi gửi lại; duyệt bản gửi cũ | Chỉ bản gửi hiện hành được xử lý; bản cũ không được xuất bản |
| AC-14 | Hai người cùng duyệt hoặc rút duyệt cùng lúc xuất bản | Một kết quả hợp lệ; bên còn lại nhận xung đột, không ghi đè |
| AC-15 | Người có cả quyền soạn và duyệt tự xuất bản | Được phép sau validation/xác nhận; audit ghi đúng cùng tác giả/người duyệt |
| AC-16 | Soạn v2 khi v1 đã xuất bản | Student vẫn đọc v1; v2 nháp không lọt vào reader/audio/chatbot |
| AC-17 | Xuất bản v2 | Reader chuyển sang v2; audit/media đúng phiên bản; lịch sử học v1 giữ lại |
| AC-18 | Ngừng xuất bản khi chỉ mục/cache còn nội dung | Reader/tệp/audio mới bị chặn; chatbot không dùng nội dung bị thu hồi trong câu trả lời mới |
| AC-19 | Xuất bản v2 nhưng chỉ mục v2 chưa sẵn sàng | Không dùng v1/nháp làm fallback; thông báo nguồn chưa đủ nếu cần |
| AC-20 | Chat hỏi môn không được cấp hoặc đang trong kỳ thi | Không truy xuất nguồn trái quyền; áp dụng BR-16 trong bối cảnh thi |
| AC-21 | Mở lại lịch sử chat có nguồn bị thu hồi | Giữ câu trả lời cũ; nguồn hiển thị không khả dụng, không mở vòng qua quyền |
| AC-22 | Tự đánh dấu đã học; chỉ mở trang/nghe hết; cập nhật bài | Chỉ hành động xác nhận đánh dấu; giữ lịch sử phiên bản, báo cập nhật |
| AC-23 | Vị trí lưu ở khối cũ đã đổi/xóa trong v2 | Không nhảy nhầm phần; thông báo và đưa về điểm bắt đầu phù hợp |
| AC-24 | Student báo lỗi khối thuộc v1 sau khi có v2 | Phản hồi vẫn trỏ v1/khối gốc; giảng viên/phụ trách thấy được; không tự sửa bài |
| AC-25 | Xóa thông thường bài từng xuất bản | Không xóa vĩnh viễn phiên bản, audit hoặc liên kết phản hồi |
| AC-26 | Soạn, đổi thứ tự khối và duyệt chỉ bằng bàn phím | Hoàn thành được; focus ổn định, lỗi được thông báo, không cần kéo thả |
| AC-27 | Đọc bảng/sơ đồ/code bằng Chrome + NVDA | Header/ngữ cảnh, thành phần/quan hệ và code đọc/điều hướng được theo thứ tự |
| AC-28 | Bật audio/TTS, phóng to và tương phản | Không tự chồng audio trong ứng dụng; điều khiển có label/focus và không mất chức năng |
| AC-29 | Gọi luồng publish/tệp cũ để bỏ qua kiểm duyệt mới | Vẫn áp dụng cùng quyền Department, validation và trạng thái |
| AC-30 | Kết quả xử lý nền cũ trả về sau khi đã sửa bản kế tiếp | Không ghi đè snapshot hoặc gắn audio/OCR sai LessonVersion |

Không chạy test ứng dụng trong tác vụ viết spec này. Các hàng trên là yêu cầu nghiệm thu cần triển khai; không phải kết quả test đã chạy.

## Out of Scope

- Phỏng vấn lại hoặc thay đổi baseline đã được xác nhận; triển khai ứng dụng, migration production hoặc triển khai dịch vụ trong tác vụ viết spec.
- Bản bài học riêng theo lớp, chia sẻ học liệu liên trường và hỗ trợ nhiều trường trong đợt thí điểm. Mô hình dữ liệu vẫn giữ ranh giới University để mở rộng.
- Hệ thống LMS đầy đủ: điểm danh học, giao/nộp bài, diễn đàn, quản lý điểm học tập hoặc thay syllabus của trường.
- Chạy/chấm code trong khối bài học; sandbox PRF192/thi PE, rubric và test case chấm thi là nghiệp vụ riêng.
- Trình vẽ sơ đồ kéo thả, bảng ô gộp/lồng nhau, tự chuyển chính xác mọi sơ đồ/bảng/code bằng AI, hoặc chứng nhận tự động tính đúng chuyên môn.
- Đồng biên tập thời gian thực; quy trình bắt buộc hai người duyệt; cấm tự duyệt; tự xuất bản theo kết quả OCR.
- Tự suy luận mức hiểu/hoàn thành từ lượt xem hoặc thời lượng nghe, tự đồng bộ hoàn thành sang phiên bản mới.
- Tuyên bố hỗ trợ mọi hệ điều hành/trình duyệt/screen reader chưa kiểm chứng; tự điều khiển NVDA hoặc thu hồi dữ liệu đã tải về máy người học.
- Thay đổi bảo mật ứng dụng thi desktop, gesture, speech-to-text, cấu trúc đề thi hoặc chấm thi; xóa actor Examiner.
- Refactor toàn bộ tài nguyên thi sang Media hoặc cam kết chọn nhà cung cấp OCR/TTS/AI và SLA mới trong spec này.

## Further Notes

- Đây là tổng hợp các quyết định đã chốt, không phải bản SRS Drive đã được sửa. Tác vụ này chỉ xuất bản spec vào issue tracker Markdown cục bộ theo cấu hình dự án; nơi lưu spec không có nghĩa tính năng phải triển khai trong desktop.
- Bổ sung muộn của người dùng thay thế phương án ban đầu: không có một người phụ trách duyệt cho mỗi môn; có một hoặc nhiều Lecturer được cấp quyền duyệt mọi môn trong Department. Staff của trường, thay cho Admin dịch vụ, quản lý phân công/quyền duyệt. Bản ghi Q17–Q23 phải đọc cùng sự điều chỉnh này.
- Các quy tắc an toàn về xung đột, kết quả xử lý trễ và vị trí học sau cập nhật là cách làm cụ thể để bảo đảm baseline phiên bản bất biến, không ghi đè và không đọc sai nguồn; không thêm workflow sản phẩm mới.
- Thí điểm theo Review 2: tại FPT, các môn Tiếng Anh, SWR302 và PRF192; chỉ xác nhận hỗ trợ phương pháp/nội dung đã kiểm chứng. Không mở rộng sang học sinh phổ thông: người dùng đã xác nhận Staff tạo Lecturer và Student.
- Hướng kiểm thử được người dùng xác nhận: API là ranh giới chính, bổ sung tương tác web và kiểm thử Chrome + NVDA. Không cần thêm vòng duyệt nghiệp vụ trước khi dùng spec làm đầu vào lập kế hoạch triển khai.
- Nguồn đã đối chiếu: [Review 2 — mục 5](https://docs.google.com/document/d/1kruMQXCa6-KgtbbSp8Ond1MaUqrHjNOekCBf-944YP0/edit), [Report 3 — SRS](https://docs.google.com/document/d/11ayV2Wzl0esDmCPepplkYcRcSfLVzwn_/edit), [Report 1 — Project Introduction](https://docs.google.com/document/d/12Ox5Cw7kMtwa9r4X1LxPWzhDGOSWFBzm/edit), [Report 4 — Software Design Document](https://docs.google.com/document/d/1NIDyJa8tpZWGGEvIbRH9XvLh6lS9qdmV/edit), và hiện trạng source/test được đọc ngày 2026-11-08.
