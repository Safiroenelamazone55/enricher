// GENERADO por _tools_build/build_informe.py desde app.js (Informes). NO editar a mano.
// Qué widgets lleva cada pestaña y de qué fuentes de datos se alimenta cada widget: el servidor lo usa para exponer SOLO lo que una pestaña compartida necesita.
module.exports = {
 "sys": {
  "overview": {
   "nombre": "Overview",
   "widgets": [
    "funnel",
    "class",
    "ftime",
    "vol_ov",
    "tasks",
    "channels",
    "problems"
   ]
  },
  "campaigns": {
   "nombre": "Campañas",
   "widgets": [
    "funnel",
    "camp_perf",
    "ftime",
    "cohorts",
    "steps"
   ]
  },
  "activity": {
   "nombre": "Actividad",
   "widgets": [
    "kpi_out",
    "volume",
    "churn",
    "capacity",
    "act_email",
    "act_li",
    "act_wa",
    "act_sms",
    "act_calls"
   ]
  },
  "team": {
   "nombre": "Equipo",
   "widgets": [
    "t_rank",
    "t_tasks",
    "t_calls",
    "t_cap",
    "t_trends",
    "t_matrix"
   ]
  },
  "calls": {
   "nombre": "Llamadas",
   "widgets": [
    "c_kpi",
    "c_day",
    "c_list"
   ]
  }
 },
 "srcs": {
  "funnel": [
   "dash"
  ],
  "class": [
   "overview"
  ],
  "ftime": [
   "overview",
   "campaigns"
  ],
  "tasks": [
   "overview"
  ],
  "channels": [
   "overview"
  ],
  "problems": [
   "overview"
  ],
  "camp_perf": [
   "campaigns"
  ],
  "cohorts": [
   "campaigns"
  ],
  "steps": [
   "campaigns"
  ],
  "kpi_out": [
   "activity"
  ],
  "volume": [
   "activity"
  ],
  "vol_ov": [
   "activity"
  ],
  "churn": [
   "activity"
  ],
  "capacity": [
   "activity"
  ],
  "act_email": [
   "activity"
  ],
  "act_li": [
   "activity"
  ],
  "act_wa": [
   "activity"
  ],
  "act_sms": [
   "activity"
  ],
  "act_calls": [
   "activity"
  ],
  "t_rank": [
   "team"
  ],
  "t_tasks": [
   "team"
  ],
  "t_calls": [
   "team"
  ],
  "t_cap": [
   "team"
  ],
  "t_trends": [
   "team"
  ],
  "t_matrix": [
   "team"
  ],
  "c_kpi": [
   "calls"
  ],
  "c_day": [
   "calls"
  ],
  "c_list": [
   "calls"
  ]
 }
};
