import AppKit

let root = ".scratch/boxbag-detail-set"
let sourcePath = ".scratch/volc-connect/out.png"
let source = NSImage(contentsOfFile: sourcePath)!
let sourceSize = source.size
let size = NSSize(width: 2048, height: 2048)

let ink = NSColor(calibratedRed: 0.055, green: 0.145, blue: 0.105, alpha: 1)
let forest = NSColor(calibratedRed: 0.047, green: 0.180, blue: 0.125, alpha: 1)
let deepForest = NSColor(calibratedRed: 0.025, green: 0.105, blue: 0.077, alpha: 1)
let sage = NSColor(calibratedRed: 0.600, green: 0.690, blue: 0.565, alpha: 1)
let paper = NSColor(calibratedRed: 0.955, green: 0.941, blue: 0.900, alpha: 1)
let warmWhite = NSColor(calibratedRed: 0.988, green: 0.981, blue: 0.952, alpha: 1)
let muted = NSColor(calibratedRed: 0.365, green: 0.407, blue: 0.345, alpha: 1)
let accent = NSColor(calibratedRed: 0.780, green: 0.510, blue: 0.255, alpha: 1)

func R(_ x: CGFloat, _ top: CGFloat, _ width: CGFloat, _ height: CGFloat) -> NSRect {
    NSRect(x: x, y: size.height - top - height, width: width, height: height)
}

func sourceCrop(_ x: CGFloat, _ top: CGFloat, _ width: CGFloat, _ height: CGFloat) -> NSRect {
    NSRect(
        x: x,
        y: sourceSize.height - top - height,
        width: width,
        height: height
    )
}

func fill(_ rect: NSRect, _ color: NSColor) {
    color.setFill()
    NSBezierPath(rect: rect).fill()
}

func rounded(_ rect: NSRect, _ radius: CGFloat, _ color: NSColor) {
    color.setFill()
    NSBezierPath(roundedRect: rect, xRadius: radius, yRadius: radius).fill()
}

func strokeRounded(_ rect: NSRect, _ radius: CGFloat, _ color: NSColor, _ width: CGFloat) {
    color.setStroke()
    let path = NSBezierPath(roundedRect: rect, xRadius: radius, yRadius: radius)
    path.lineWidth = width
    path.stroke()
}

func drawImage(
    _ image: NSImage,
    in destination: NSRect,
    from source: NSRect,
    radius: CGFloat = 0
) {
    let sourceAspect = source.width / source.height
    let destinationAspect = destination.width / destination.height
    var fittedSource = source
    if sourceAspect > destinationAspect {
        let fittedWidth = source.height * destinationAspect
        fittedSource.origin.x += (source.width - fittedWidth) / 2
        fittedSource.size.width = fittedWidth
    } else if sourceAspect < destinationAspect {
        let fittedHeight = source.width / destinationAspect
        fittedSource.origin.y += (source.height - fittedHeight) / 2
        fittedSource.size.height = fittedHeight
    }
    NSGraphicsContext.saveGraphicsState()
    if radius > 0 {
        NSBezierPath(roundedRect: destination, xRadius: radius, yRadius: radius).addClip()
    }
    image.draw(in: destination, from: fittedSource, operation: .sourceOver, fraction: 1)
    NSGraphicsContext.restoreGraphicsState()
}

func text(
    _ value: String,
    in rect: NSRect,
    font: NSFont,
    color: NSColor,
    alignment: NSTextAlignment = .left,
    lineSpacing: CGFloat = 0,
    kern: CGFloat = 0
) {
    let paragraph = NSMutableParagraphStyle()
    paragraph.alignment = alignment
    paragraph.lineSpacing = lineSpacing
    paragraph.lineBreakMode = .byWordWrapping
    let attributes: [NSAttributedString.Key: Any] = [
        .font: font,
        .foregroundColor: color,
        .paragraphStyle: paragraph,
        .kern: kern
    ]
    NSString(string: value).draw(in: rect, withAttributes: attributes)
}

func pill(_ label: String, in rect: NSRect, fill fillColor: NSColor, textColor: NSColor, fontSize: CGFloat = 30) {
    rounded(rect, rect.height / 2, fillColor)
    text(
        label,
        in: NSRect(x: rect.minX + 24, y: rect.minY + 7, width: rect.width - 48, height: rect.height - 10),
        font: .systemFont(ofSize: fontSize, weight: .semibold),
        color: textColor,
        alignment: .center
    )
}

func snowflake(center: NSPoint, radius: CGFloat, color: NSColor, width: CGFloat = 5) {
    color.setStroke()
    for index in 0..<6 {
        let angle = CGFloat(index) * .pi / 3
        let path = NSBezierPath()
        path.lineWidth = width
        path.lineCapStyle = .round
        path.move(to: center)
        path.line(to: NSPoint(
            x: center.x + cos(angle) * radius,
            y: center.y + sin(angle) * radius
        ))
        path.stroke()
    }
}

func render(_ name: String, draw: () -> Void) {
    let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: Int(size.width),
        pixelsHigh: Int(size.height),
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .deviceRGB,
        bytesPerRow: 0,
        bitsPerPixel: 0
    )!
    let context = NSGraphicsContext(bitmapImageRep: rep)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = context
    draw()
    NSGraphicsContext.restoreGraphicsState()
    let data = rep.representation(using: .png, properties: [:])!
    try! data.write(to: URL(fileURLWithPath: "\(root)/\(name)"))
    print("saved \(name)")
}

let bagCrop = sourceCrop(985, 300, 1030, 1548)
let detailCrops = [
    ("提手", "HANDLE", sourceCrop(1060, 280, 600, 420)),
    ("拉链", "ZIPPER", sourceCrop(1110, 690, 820, 300)),
    ("品牌标识", "BADGE", sourceCrop(1400, 930, 300, 300)),
    ("侧边口袋", "SIDE POCKET", sourceCrop(1690, 990, 330, 720)),
    ("面料纹理", "FABRIC", sourceCrop(1100, 1250, 500, 500)),
    ("包边与走线", "STITCHING", sourceCrop(1000, 1710, 900, 270))
]

render("02_capacity_12l.png") {
    fill(R(0, 0, 2048, 2048), paper)
    fill(R(0, 0, 34, 2048), forest)

    text(
        "CHENYE  /  DAILY LUNCH",
        in: R(145, 92, 740, 50),
        font: .systemFont(ofSize: 29, weight: .semibold),
        color: muted,
        kern: 3.2
    )
    text(
        "晨野",
        in: R(142, 152, 260, 110),
        font: .systemFont(ofSize: 82, weight: .bold),
        color: ink
    )
    text(
        "12L",
        in: R(118, 255, 800, 410),
        font: .systemFont(ofSize: 360, weight: .bold),
        color: forest,
        kern: -12
    )
    text(
        "大容量\n午餐保温包",
        in: R(145, 650, 720, 260),
        font: .systemFont(ofSize: 108, weight: .bold),
        color: ink,
        lineSpacing: 8
    )
    text(
        "日常便当、饮品与随身小物，\n一包收纳刚刚好。",
        in: R(150, 945, 620, 150),
        font: .systemFont(ofSize: 42, weight: .regular),
        color: muted,
        lineSpacing: 12
    )

    rounded(R(930, 190, 1020, 1590), 66, deepForest)
    drawImage(source, in: R(950, 210, 980, 1550), from: bagCrop, radius: 54)
    rounded(R(995, 1548, 430, 118), 59, NSColor(calibratedWhite: 0.02, alpha: 0.72))
    text(
        "SAGE GREEN  /  鼠尾草绿",
        in: R(1022, 1574, 376, 56),
        font: .systemFont(ofSize: 25, weight: .semibold),
        color: warmWhite,
        alignment: .center,
        kern: 1.4
    )

    pill("12L 容量", in: R(150, 1650, 230, 88), fill: forest, textColor: warmWhite, fontSize: 27)
    pill("6h 保温", in: R(410, 1650, 230, 88), fill: NSColor(calibratedRed: 0.85, green: 0.88, blue: 0.81, alpha: 1), textColor: forest, fontSize: 27)
    pill("手提通勤", in: R(670, 1650, 250, 88), fill: NSColor(calibratedRed: 0.85, green: 0.88, blue: 0.81, alpha: 1), textColor: forest, fontSize: 27)

    text(
        "01  /  CAPACITY",
        in: R(150, 1886, 440, 42),
        font: .systemFont(ofSize: 25, weight: .medium),
        color: muted,
        kern: 2.4
    )
}

render("03_detail_macro.png") {
    fill(R(0, 0, 2048, 2048), deepForest)
    text(
        "CLOSE-UP  /  06 DETAILS",
        in: R(120, 80, 720, 46),
        font: .systemFont(ofSize: 26, weight: .semibold),
        color: sage,
        kern: 3
    )
    text(
        "细看每一处",
        in: R(112, 128, 920, 120),
        font: .systemFont(ofSize: 102, weight: .bold),
        color: warmWhite
    )
    text(
        "同一只保温午餐包的结构与材质细节",
        in: R(120, 252, 920, 62),
        font: .systemFont(ofSize: 34, weight: .regular),
        color: NSColor(calibratedWhite: 0.78, alpha: 1)
    )
    text(
        "晨野  /  CHENYE",
        in: R(1515, 100, 410, 48),
        font: .systemFont(ofSize: 29, weight: .semibold),
        color: sage,
        alignment: .right,
        kern: 2.4
    )

    let cardWidth: CGFloat = 560
    let cardHeight: CGFloat = 700
    let xPositions: [CGFloat] = [122, 744, 1366]
    let topPositions: [CGFloat] = [360, 1130]

    for index in 0..<detailCrops.count {
        let item = detailCrops[index]
        let column = index % 3
        let row = index / 3
        let card = R(xPositions[column], topPositions[row], cardWidth, cardHeight)
        rounded(card, 38, NSColor(calibratedRed: 0.065, green: 0.185, blue: 0.140, alpha: 1))
        drawImage(
            source,
            in: NSRect(x: card.minX + 14, y: card.minY + 138, width: card.width - 28, height: card.height - 208),
            from: item.2,
            radius: 28
        )
        text(
            String(format: "%02d", index + 1),
            in: NSRect(x: card.minX + 30, y: card.maxY - 74, width: 120, height: 42),
            font: .systemFont(ofSize: 24, weight: .medium),
            color: sage,
            kern: 1.6
        )
        text(
            item.0,
            in: NSRect(x: card.minX + 28, y: card.minY + 48, width: 310, height: 62),
            font: .systemFont(ofSize: 39, weight: .bold),
            color: warmWhite
        )
        text(
            item.1,
            in: NSRect(x: card.minX + 28, y: card.minY + 16, width: 400, height: 28),
            font: .systemFont(ofSize: 19, weight: .semibold),
            color: sage,
            kern: 2
        )
    }
}

render("04_insulation_6h.png") {
    let gradient = NSGradient(
        starting: NSColor(calibratedRed: 0.055, green: 0.235, blue: 0.167, alpha: 1),
        ending: NSColor(calibratedRed: 0.020, green: 0.095, blue: 0.072, alpha: 1)
    )!
    gradient.draw(in: R(0, 0, 2048, 2048), angle: 18)

    text(
        "INSULATION  /  6H",
        in: R(130, 94, 700, 46),
        font: .systemFont(ofSize: 26, weight: .semibold),
        color: sage,
        kern: 3
    )
    text(
        "6h",
        in: R(112, 154, 700, 440),
        font: .systemFont(ofSize: 390, weight: .bold),
        color: warmWhite,
        kern: -14
    )
    text(
        "长效保温",
        in: R(126, 580, 700, 140),
        font: .systemFont(ofSize: 122, weight: .bold),
        color: warmWhite
    )
    text(
        "晨野 12L 保温午餐包，\n为日常通勤午餐留住温度。",
        in: R(130, 760, 600, 150),
        font: .systemFont(ofSize: 40, weight: .regular),
        color: NSColor(calibratedWhite: 0.82, alpha: 1),
        lineSpacing: 13
    )

    snowflake(
        center: NSPoint(x: 720, y: size.height - 370),
        radius: 80,
        color: sage,
        width: 7
    )

    rounded(R(845, 180, 1090, 1660), 64, NSColor(calibratedWhite: 0.04, alpha: 0.32))
    drawImage(source, in: R(870, 205, 1040, 1610), from: bagCrop, radius: 50)

    let features = [
        ("保温", "KEEP WARM"),
        ("保冷", "KEEP COOL"),
        ("通勤", "COMMUTE")
    ]
    for (index, feature) in features.enumerated() {
        let top = 1360 + CGFloat(index) * 170
        rounded(R(130, top, 570, 135), 28, NSColor(calibratedWhite: 1, alpha: 0.09))
        strokeRounded(R(130, top, 570, 135), 28, NSColor(calibratedWhite: 1, alpha: 0.14), 2)
        text(
            feature.0,
            in: R(166, top + 22, 230, 58),
            font: .systemFont(ofSize: 38, weight: .bold),
            color: warmWhite
        )
        text(
            feature.1,
            in: R(166, top + 82, 430, 28),
            font: .systemFont(ofSize: 18, weight: .semibold),
            color: sage,
            kern: 2
        )
    }
}

render("05_commute_carry.png") {
    fill(R(0, 0, 2048, 2048), deepForest)
    rounded(R(900, 170, 1020, 1710), 62, NSColor(calibratedWhite: 0.03, alpha: 0.32))
    drawImage(source, in: R(922, 192, 976, 1666), from: bagCrop, radius: 48)

    text(
        "EVERYDAY COMMUTE",
        in: R(135, 120, 690, 46),
        font: .systemFont(ofSize: 26, weight: .semibold),
        color: sage,
        kern: 3.4
    )
    text(
        "便携通勤",
        in: R(120, 210, 820, 150),
        font: .systemFont(ofSize: 124, weight: .bold),
        color: warmWhite
    )
    text(
        "一拎就走\n午餐刚刚好",
        in: R(132, 385, 690, 300),
        font: .systemFont(ofSize: 88, weight: .bold),
        color: warmWhite,
        lineSpacing: 12
    )

    rounded(R(130, 780, 440, 3), 2, NSColor(calibratedWhite: 1, alpha: 0.35))
    text(
        "提手设计",
        in: R(132, 830, 330, 62),
        font: .systemFont(ofSize: 42, weight: .semibold),
        color: warmWhite
    )
    text(
        "宽提手结构，适合日常手提携行。",
        in: R(132, 900, 560, 100),
        font: .systemFont(ofSize: 31, weight: .regular),
        color: NSColor(calibratedWhite: 0.82, alpha: 1),
        lineSpacing: 8
    )
    text(
        "侧边口袋",
        in: R(132, 1040, 330, 62),
        font: .systemFont(ofSize: 42, weight: .semibold),
        color: warmWhite
    )
    text(
        "随手放置餐巾、饮品或小物。",
        in: R(132, 1110, 560, 100),
        font: .systemFont(ofSize: 31, weight: .regular),
        color: NSColor(calibratedWhite: 0.82, alpha: 1),
        lineSpacing: 8
    )

    rounded(R(120, 1698, 555, 120), 60, NSColor(calibratedWhite: 0.04, alpha: 0.92))
    text(
        "晨野 12L 保温午餐包",
        in: R(152, 1731, 500, 55),
        font: .systemFont(ofSize: 32, weight: .semibold),
        color: warmWhite,
        alignment: .center
    )
}

render("06_lifestyle_editorial.png") {
    fill(R(0, 0, 2048, 2048), warmWhite)
    fill(R(0, 0, 2048, 230), forest)
    text(
        "CHENYE  /  LUNCH, SLOW DOWN",
        in: R(120, 78, 1000, 50),
        font: .systemFont(ofSize: 27, weight: .semibold),
        color: warmWhite,
        kern: 3.2
    )
    text(
        "午餐时间，\n也要有仪式感。",
        in: R(120, 338, 900, 310),
        font: .systemFont(ofSize: 105, weight: .bold),
        color: ink,
        lineSpacing: 10
    )
    text(
        "一只简单耐看的保温午餐包，装下日常，也装下一点从容。",
        in: R(126, 700, 720, 120),
        font: .systemFont(ofSize: 37, weight: .regular),
        color: muted,
        lineSpacing: 11
    )

    rounded(R(930, 270, 980, 1080), 58, NSColor(calibratedRed: 0.885, green: 0.895, blue: 0.835, alpha: 1))
    drawImage(source, in: R(952, 292, 936, 1036), from: bagCrop, radius: 46)
    text(
        "SAGE GREEN",
        in: R(1000, 1350, 430, 34),
        font: .systemFont(ofSize: 22, weight: .semibold),
        color: muted,
        kern: 3
    )
    text(
        "鼠尾草绿",
        in: R(1000, 1394, 500, 70),
        font: .systemFont(ofSize: 46, weight: .semibold),
        color: ink
    )

    let circles: [(NSRect, NSRect, String)] = [
        (R(115, 1110, 240, 240), sourceCrop(1080, 180, 600, 500), "提手"),
        (R(430, 1225, 200, 200), sourceCrop(1400, 930, 300, 300), "品牌织标")
    ]
    for (rect, crop, label) in circles {
        rounded(rect, rect.width / 2, NSColor(calibratedRed: 0.86, green: 0.885, blue: 0.815, alpha: 1))
        drawImage(source, in: NSRect(x: rect.minX + 8, y: rect.minY + 8, width: rect.width - 16, height: rect.height - 16), from: crop, radius: (rect.width - 16) / 2)
        text(
            label,
            in: R(rect.minX, 2048 - rect.maxY + rect.height + 18, rect.width, 36),
            font: .systemFont(ofSize: 22, weight: .semibold),
            color: muted,
            alignment: .center
        )
    }

    rounded(R(100, 1540, 890, 3), 2, NSColor(calibratedRed: 0.72, green: 0.75, blue: 0.68, alpha: 1))
    text(
        "12L",
        in: R(100, 1582, 260, 150),
        font: .systemFont(ofSize: 132, weight: .bold),
        color: forest
    )
    text(
        "大容量",
        in: R(340, 1609, 220, 70),
        font: .systemFont(ofSize: 37, weight: .semibold),
        color: ink
    )
    text(
        "6h",
        in: R(610, 1582, 200, 150),
        font: .systemFont(ofSize: 132, weight: .bold),
        color: forest
    )
    text(
        "长效保温",
        in: R(790, 1609, 260, 70),
        font: .systemFont(ofSize: 37, weight: .semibold),
        color: ink
    )
    text(
        "晨野 12L 保温午餐包",
        in: R(100, 1825, 840, 70),
        font: .systemFont(ofSize: 32, weight: .medium),
        color: muted,
        kern: 1.2
    )
}

render("07_feature_summary.png") {
    fill(R(0, 0, 2048, 2048), paper)
    rounded(R(76, 76, 1896, 1896), 56, forest)
    text(
        "MEET YOUR DAILY LUNCH BAG",
        in: R(146, 135, 900, 42),
        font: .systemFont(ofSize: 25, weight: .semibold),
        color: sage,
        kern: 3
    )
    text(
        "晨野 12L\n保温午餐包",
        in: R(140, 210, 820, 290),
        font: .systemFont(ofSize: 96, weight: .bold),
        color: warmWhite,
        lineSpacing: 6
    )

    rounded(R(970, 170, 930, 900), 50, NSColor(calibratedWhite: 0.03, alpha: 0.28))
    drawImage(source, in: R(992, 192, 886, 856), from: bagCrop, radius: 38)

    let rows: [(String, String, String)] = [
        ("12L", "大容量", "午餐、饮品与随身小物"),
        ("6h", "长效保温", "为日常通勤留住温度"),
        ("01", "手提设计", "宽提手结构，随手提走"),
        ("02", "侧边收纳", "餐巾、饮品或小物随手放"),
        ("03", "顺滑拉链", "黑色拉链与包边细节"),
        ("04", "品牌织标", "晨野 CHENYE 方形标识")
    ]
    for (index, row) in rows.enumerated() {
        let column = index % 2
        let item = index / 2
        let x = 145 + CGFloat(column) * 850
        let top = 1145 + CGFloat(item) * 185
        text(
            row.0,
            in: R(x, top, 110, 70),
            font: .systemFont(ofSize: 48, weight: .bold),
            color: sage
        )
        text(
            row.1,
            in: R(x + 115, top + 2, 260, 58),
            font: .systemFont(ofSize: 36, weight: .semibold),
            color: warmWhite
        )
        text(
            row.2,
            in: R(x + 115, top + 60, 460, 48),
            font: .systemFont(ofSize: 24, weight: .regular),
            color: NSColor(calibratedWhite: 0.75, alpha: 1)
        )
    }

    rounded(R(145, 1700, 930, 3), 2, NSColor(calibratedWhite: 1, alpha: 0.22))
    text(
        "CHENYE  /  MADE FOR EVERYDAY COMMUTE",
        in: R(145, 1760, 1100, 45),
        font: .systemFont(ofSize: 23, weight: .semibold),
        color: sage,
        kern: 2.4
    )
    text(
        "商品图示取自同一张主图，确保包型、颜色与标识一致。",
        in: R(145, 1830, 1100, 48),
        font: .systemFont(ofSize: 24, weight: .regular),
        color: NSColor(calibratedWhite: 0.71, alpha: 1)
    )
}
