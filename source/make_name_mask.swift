// swift source/make_name_mask.swift   (run from the project folder)
// Draws the plinth inscription, white on black, into source/new-bust/name-mask.png for render.py.
import AppKit

let lines = ["YASHRAJ AYASKANTA", "GARNAYAK"]
let width = 2200, height = 500 // 4.4 : 1, the shape of the panel on the stone (1.10 x 0.25 in render.py)

let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: width, pixelsHigh: height, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
NSColor.black.setFill()
NSRect(x: 0, y: 0, width: width, height: height).fill()

func styled(_ text: String, _ size: CGFloat) -> NSAttributedString {
    NSAttributedString(string: text, attributes: [
        .font: NSFont(name: "TimesNewRomanPS-BoldMT", size: size)!,
        .foregroundColor: NSColor.white,
        .kern: size * 0.03,
        .strokeColor: NSColor.white,
        .strokeWidth: -1.2, // slightly heavier, so thin strokes survive at phone size
    ])
}

// One size for both lines: the longest line fills the panel, but two lines must also fit its height.
let longest = lines.map { styled($0, 100).size().width }.max()!
let size = min(100 * CGFloat(width) * 0.985 / longest, CGFloat(height) * 0.56)
let capHeight = NSFont(name: "TimesNewRomanPS-BoldMT", size: size)!.capHeight
let gap = (CGFloat(height) - 2 * capHeight) / 3
for (index, line) in lines.enumerated() {
    let text = styled(line, size)
    let baseline = CGFloat(height) - gap * CGFloat(index + 1) - capHeight * CGFloat(index + 1)
    let font = NSFont(name: "TimesNewRomanPS-BoldMT", size: size)!
    text.draw(at: NSPoint(x: (CGFloat(width) - text.size().width) / 2, y: baseline + font.descender))
}
try rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "source/new-bust/name-mask.png"))
print("size \(Int(size)), cap height \(Int(capHeight)) of \(height)")
