// components/QAFormTemplate.jsx
import React from "react";

const groupComponentFields = (flatData) => {
    const grouped = {};
  
    // Step 1: Parse all component titles
    Object.entries(flatData).forEach(([key, value]) => {
      const match = key.match(/^(C\d{3})_COMP$/);
      if (match) {
        const compId = match[1];
        if (!grouped[compId]) grouped[compId] = { title: value, questions: {} };
      }
    });
  
    // Step 2: Match questions to components
    Object.entries(flatData).forEach(([key, value]) => {
      const qMatch = key.match(/^Q(\d{3})_QUESTION$/);
      const pMatch = key.match(/^Q(\d{3})_PTS_DEDUCTIBLE$/);
  
      if (qMatch) {
        const qId = `Q${qMatch[1]}`;
        const questionText = value;
  
        if (typeof questionText === "string") {
          const compPrefixMatch = questionText.match(/^(C\d{3}) -/);
          if (compPrefixMatch) {
            const compId = compPrefixMatch[1];
            if (!grouped[compId]) grouped[compId] = { title: "Untitled Component", questions: {} };
            if (!grouped[compId].questions[qId]) grouped[compId].questions[qId] = {};
            grouped[compId].questions[qId]["QUESTION"] = questionText.replace(`${compId} - `, "");
          }
        }
      }
  
      if (pMatch) {
        const qId = `Q${pMatch[1]}`;
        Object.entries(grouped).forEach(([compId, compData]) => {
          if (compData.questions[qId]) {
            compData.questions[qId]["PTS_DEDUCTIBLE"] = value;
          }
        });
      }
    });
  
    return grouped;
  };
  
  const QAFormTemplate = ({ form }) => {
    if (!form || !form.components) return null;
  
    const groupedData = groupComponentFields(form.components);
  
    return (
      <div className="overflow-x-auto">
        <table className="w-full border border-gray-300 text-sm">
          <thead>
            <tr className="bg-blue-900 text-white">
              <th className="text-left px-4 py-2 w-1/3">QA Component</th>
              <th className="text-left px-4 py-2 w-1/2">QA Attribute</th>
              <th className="text-center px-4 py-2 w-1/3">Pts Deduction</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(groupedData).map(([compKey, compData]) => {
              const { title, questions } = compData;
              const qEntries = Object.entries(questions);
  
              return qEntries.map(([qKey, qVal], idx) => (
                <tr key={`${compKey}-${qKey}`} className="border-t border-gray-200">
                  {idx === 0 && (
                    <td rowSpan={qEntries.length} className="font-bold px-4 py-2 align-top whitespace-nowrap">
                      {title}
                    </td>
                  )}
                  <td className="px-4 py-2">{qVal.QUESTION || "—"}</td>
                  <td className="text-center px-4 py-2">{qVal.PTS_DEDUCTIBLE || "—"}</td>
                </tr>
              ));
            })}
          </tbody>
        </table>
      </div>
    );
  };
  
  export default QAFormTemplate;