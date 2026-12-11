"""Print one institution-facing evidence report with an embedded CJK TrueType font."""
import argparse
import json
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import KeepTogether, Paragraph, SimpleDocTemplate, Spacer


def render(report, target, font, version):
    pdfmetrics.registerFont(TTFont("ReportChinese", str(font)))
    doc = SimpleDocTemplate(str(target), pagesize=A4, topMargin=26*mm,
                            bottomMargin=24*mm, leftMargin=22*mm, rightMargin=22*mm,
                            title=report["title"], author="Spec2Ship")
    styles = {}
    for name, size, leading, color, space in (
        ("title", 23, 31, "#183b36", 10), ("summary", 15, 21, "#174e40", 10),
        ("heading", 13, 19, "#1d423a", 4), ("body", 10, 15, "#263733", 5),
        ("note", 8.5, 13, "#475c55", 4)
    ):
        styles[name] = ParagraphStyle(name, fontName="ReportChinese", fontSize=size,
                                      leading=leading, textColor=colors.HexColor(color),
                                      spaceAfter=space, alignment=TA_LEFT, wordWrap="CJK")

    def line(text, style="body"):
        return Paragraph(escape(str(text)), styles[style])

    def frame(canvas, document):
        canvas.saveState()
        canvas.setStrokeColor(colors.HexColor("#91aba0"))
        canvas.line(22*mm, 275*mm, 188*mm, 275*mm)
        canvas.setFont("Helvetica", 9)
        canvas.drawString(22*mm, 278*mm, "Spec2Ship    /    Risk Passport")
        canvas.drawRightString(188*mm, 278*mm, "0.2.0   /   INSTITUTIONAL PILOT")
        canvas.setFont("ReportChinese", 8)
        canvas.drawString(22*mm, 14*mm, f'{report["id"]}  ·  报告版本 {version}')
        canvas.drawRightString(188*mm, 14*mm, f'第 {document.page} 页')
        canvas.restoreState()

    source_names = {s["id"]: s["label"] for s in report["sources"]}
    kind = {"mainnet": "主网归档", "synthetic": "合成规则案例", "testnet": "测试网归档"}
    states = {"verified": "已核实", "signal": "有线索", "missing": "待补证", "conflict": "有冲突"}
    story = [line(report["title"], "title"), line(report["summary"], "summary"),
             line(f'{kind.get(report["kind"],report["kind"])}  /  {report["network"]}  /  截止区块 {report["throughHeight"]:,}', "note"),
             line(f'报告主体  {report["subject"]["value"]}', "note"),
             line(f'覆盖范围  {report["scope"]}', "note"),
             line(f'判定规则  {report["ruleVersion"]}', "note"), Spacer(1, 4*mm)]
    for claim in report["claims"]:
        sources = "、".join(source_names[key] for key in claim["evidence"])
        story.append(KeepTogether([
            line(claim["label"]+"  ·  "+claim["outcome"], "heading"),
            line(states[claim["status"]]+"  /  "+claim["detail"]),
            line("依据  "+sources, "note")]))
    story.append(line("覆盖与待核事项", "heading"))
    story.extend(line(item) for item in report["limitations"])
    story.append(line("复核依据", "heading"))
    for source in report["sources"]:
        story.append(line(source["label"]+"  ·  "+source["url"], "note"))
    story.append(line("本版本以随附签名清单校验文件。签发身份和撤销、更正及有效时间须分别核验。", "note"))
    doc.build(story, onFirstPage=frame, onLaterPages=frame)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path)
    parser.add_argument("pdf", type=Path)
    parser.add_argument("--font", type=Path, required=True)
    parser.add_argument("--revision", type=int, default=1)
    args = parser.parse_args()
    render(json.loads(args.report.read_text("utf-8")), args.pdf, args.font, args.revision)
