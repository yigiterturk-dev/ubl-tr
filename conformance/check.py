"""Validates invoice and despatch (e-İrsaliye) XML files against GİB's own UBL-TR XSD and Schematron.

Usage: python conformance/check.py <gib-dir> <file.xml>...
Exits 1 if any file fails. e-Arşiv files (ProfileID EARSIVFATURA) run with type=earchive, as GİB instructs.
"""
import os, sys
from lxml import etree
import lxml.isoschematron
from saxonche import PySaxonProcessor

SKELETON = os.path.join(os.path.dirname(lxml.isoschematron.__file__), "resources/xsl/iso-schematron-xslt1")
SVRL = "{http://purl.oclc.org/dsdl/svrl}"
CBC = "{urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2}"

def main() -> int:
    gib, files = sys.argv[1], sys.argv[2:]
    schematron = os.path.join(gib, "efatura/e-FaturaPaketi/schematron/UBL-TR_Main_Schematron.xml")
    maindoc = os.path.join(gib, "ubltr/UBLTR_1.2.1_Paketi/xsdrt/maindoc")
    xsds = {name: etree.XMLSchema(etree.parse(os.path.join(maindoc, f"UBL-{name}-2.1.xsd"))) for name in ("Invoice", "DespatchAdvice")}
    failed = 0
    with PySaxonProcessor(license=False) as proc:
        xslt = proc.new_xslt30_processor()
        def run(step: str, **src) -> str:
            return xslt.compile_stylesheet(stylesheet_file=os.path.join(SKELETON, step)).transform_to_string(**src)
        # GİB's rules use XPath 2 (xs:date, path/function()), so the ISO skeleton output runs on Saxon.
        included = run("iso_dsdl_include.xsl", source_file=schematron)
        expanded = run("iso_abstract_expand.xsl", xdm_node=proc.parse_xml(xml_text=included))
        validator = run("iso_svrl_for_xslt1.xsl", xdm_node=proc.parse_xml(xml_text=expanded))
        validator = validator.replace("<xsl:stylesheet", '<xsl:stylesheet xmlns:xs="http://www.w3.org/2001/XMLSchema"', 1)
        compiled = xslt.compile_stylesheet(stylesheet_text=validator)

        for f in files:
            doc = etree.parse(f)
            problems = []
            # The output is unsigned by design (the integrator signs). Stand in for the signature so the
            # XSD checks everything else; an ExtensionContent with real content is left alone.
            for ec in doc.iter("{urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2}ExtensionContent"):
                if len(ec) == 0:
                    etree.SubElement(ec, "{urn:ubl-tr:conformance}UnsignedPlaceholder")
            xsd = xsds[etree.QName(doc.getroot()).localname]
            if not xsd.validate(doc):
                problems += [f"XSD: {e.message}" for e in xsd.error_log]
            earchive = doc.findtext(f"{CBC}ProfileID") == "EARSIVFATURA"
            compiled.set_parameter("type", proc.make_string_value("earchive" if earchive else "efatura"))
            report = etree.fromstring(compiled.transform_to_string(source_file=os.path.abspath(f)).encode())
            problems += ["Schematron: " + " ".join("".join(a.itertext()).split()) for a in report.iter(f"{SVRL}failed-assert")]
            print(("FAIL " if problems else "ok   ") + os.path.basename(f))
            for p in problems:
                print("     - " + p)
            failed += bool(problems)
    return 1 if failed else 0

if __name__ == "__main__":
    sys.exit(main())
