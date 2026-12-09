// The reverse_engineering_type strings used by the Visio export.
export const T = {
  QUESTION: "Question Node",
  YES: "Yes Node",
  NO: "No Node",
  IF_COND: "if condition",
  COLLECTOR: "IF collector node",
  STATUS: "status node",
  OBLIGATION: "obligation",
  OBLIGATIONS: "Obligations Node",
  CONTROL: "control",
  ELEMENTS: "Elements of control/obligation",
  EXPLANATORY: "Explanatory Node",
  UNKNOWN: "unknown",
};

export const isYesNo = (t) => t === T.YES || t === T.NO;
