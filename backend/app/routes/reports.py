import csv
import io
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models

router = APIRouter(tags=["Reports"])


def _gather(db: Session):
    logs = db.query(models.DecisionLog).order_by(models.DecisionLog.id.desc()).limit(500).all()
    optimizations = db.query(models.Optimization).order_by(models.Optimization.id.desc()).limit(500).all()
    since = datetime.utcnow() - timedelta(days=1)
    total_savings = round(
        sum(o.estimated_saving for o in db.query(models.Optimization).filter(models.Optimization.created_at >= since).all()), 2
    )
    return logs, optimizations, total_savings


@router.get("/reports/export.csv")
def export_csv(db: Session = Depends(get_db)):
    logs, optimizations, total_savings = _gather(db)
    buf = io.StringIO()
    writer = csv.writer(buf)

    writer.writerow(["ClusterMind AI — Decision & Cost Report"])
    writer.writerow(["Generated at", datetime.utcnow().isoformat()])
    writer.writerow(["Total savings (24h, USD)", total_savings])
    writer.writerow([])

    writer.writerow(["-- Decision Logs --"])
    writer.writerow(["ID", "Type", "Decision", "Explanation", "Confidence %", "Created At"])
    for log in logs:
        writer.writerow([log.id, log.decision_type, log.decision, log.explanation, log.confidence, log.created_at])

    writer.writerow([])
    writer.writerow(["-- Cost Optimization Recommendations --"])
    writer.writerow(["ID", "GPU ID", "Estimated Saving (USD)", "Recommendation", "Created At"])
    for opt in optimizations:
        writer.writerow([opt.id, opt.gpu_id, opt.estimated_saving, opt.recommendation, opt.created_at])

    buf.seek(0)
    filename = f"clustermind_report_{datetime.utcnow().strftime('%Y%m%d_%H%M%S')}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@router.get("/reports/export.pdf")
def export_pdf(db: Session = Depends(get_db)):
    from reportlab.lib.pagesizes import letter
    from reportlab.lib import colors
    from reportlab.lib.units import inch
    from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
    from reportlab.lib.styles import getSampleStyleSheet

    logs, optimizations, total_savings = _gather(db)

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, topMargin=0.6 * inch, bottomMargin=0.6 * inch)
    styles = getSampleStyleSheet()
    elements = []

    elements.append(Paragraph("ClusterMind AI — Decision & Cost Savings Report", styles["Title"]))
    elements.append(Paragraph(f"Generated at {datetime.utcnow().isoformat()} UTC", styles["Normal"]))
    elements.append(Paragraph(f"Total estimated savings (last 24h): ${total_savings:.2f}", styles["Heading3"]))
    elements.append(Spacer(1, 16))

    elements.append(Paragraph("Decision Logs", styles["Heading2"]))
    log_rows = [["ID", "Type", "Decision", "Confidence"]]
    for log in logs[:80]:
        log_rows.append([str(log.id), log.decision_type, log.decision[:60], f"{log.confidence:.0f}%"])
    log_table = Table(log_rows, colWidths=[35, 70, 300, 60])
    log_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1b1c1c")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cccccc")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f4f4f4")]),
            ]
        )
    )
    elements.append(log_table)
    elements.append(Spacer(1, 20))

    elements.append(Paragraph("Cost Optimization Recommendations", styles["Heading2"]))
    opt_rows = [["ID", "GPU ID", "Est. Saving ($)", "Recommendation"]]
    for opt in optimizations[:60]:
        opt_rows.append([str(opt.id), str(opt.gpu_id), f"{opt.estimated_saving:.2f}", opt.recommendation[:70]])
    opt_table = Table(opt_rows, colWidths=[35, 55, 80, 295])
    opt_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1b1c1c")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cccccc")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f4f4f4")]),
            ]
        )
    )
    elements.append(opt_table)

    doc.build(elements)
    buf.seek(0)
    filename = f"clustermind_report_{datetime.utcnow().strftime('%Y%m%d_%H%M%S')}.pdf"
    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )
