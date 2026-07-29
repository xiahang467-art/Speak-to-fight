区域一：天空浮岛平台素材包

内容
----
- Sprites/：39 个已切割的独立透明 PNG
- original_sprite_sheet.png：原始素材表
- manifest.json：文件名、尺寸和分类
- preview_contact_sheet.png：切割结果预览

Unity 建议导入设置
-----------------
Texture Type：Sprite (2D and UI)
Sprite Mode：Single
Alpha Source：Input Texture Alpha
Alpha Is Transparency：开启
Mesh Type：Full Rect
Filter Mode：Bilinear
Compression：None 或 High Quality
Pixels Per Unit：建议统一设置为 100

碰撞建议
--------
platform / cliff / ground / slope：
添加 PolygonCollider2D，必要时配合 CompositeCollider2D。

decor：
不添加碰撞。

注意
----
原始生成图没有真正透明通道，浅灰棋盘格是画在图片里的。
本包已经自动去除棋盘格并导出透明 PNG。
建议导入 Unity 后检查少数浅色石块边缘。
