# Vòng trả khách Crab

Vòng của đơn chở khách trước đây lấy tọa độ tương tác của POI và dùng bán kính đến nơi mặc định 25 m. Đơn giao hàng có điểm đỗ hoặc điểm trao quà riêng dùng tọa độ do API gửi, rồi `routeToStop` dẫn đến điểm đó. Trong Gọi xe, router từng lấy cửa POI hoặc điểm chiếu lên tim đường làm điểm kết thúc.

`cityCurbStop` dùng đồ thị đường và mặt đường Hà Nội để đặt tâm vòng phía lối vào, cách bó vỉa khoảng 1 m. Đơn chở khách dùng cùng điểm và bán kính đỗ cho chỉ đường, xác nhận dừng và trả khách. Gọi xe gửi tuyến từ realtime. Client vẽ vòng tại chính điểm cuối tuyến.

| Điểm kiểm thử | Từ tâm vòng đến điểm tiếp cận |
| --- | ---: |
| Trung tâm Sát hạch | 9,8 m đến điểm tương tác, qua phần sân trước |
| Tiệm May | 8,3 m đến điểm tương tác |
| Chợ Trời | 7,8 m đến điểm tương tác |
| Khu Câu Cá | 8,3 m đến lối lên bờ, 19,7 m đến NPC trên sàn gỗ |
| Tiệm Gội Đầu | 2,6 m đến điểm tương tác |
| Ghim ở Ngõ 6 Bà Triệu | 2,2 m đến ghim, xe dừng ngoài miệng ngõ |

Ba ảnh là sơ đồ nhìn từ trên dùng dữ liệu mặt đường và tuyến xe của game. Vòng xanh dùng bán kính đỗ mặc định 2,5 m. Khoảng cách đến cửa phụ thuộc vị trí cửa so với mép đường hiện có.

- [Trung tâm Sát hạch](sat-hach.png)
- [Tiệm May](tiem-may.png)
- [Chợ Trời](cho-troi.png)
