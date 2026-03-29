/** 内置最小样例，便于无文件时体验闭环（仍建议用真实 demodocs CSV） */
export const SAMPLE_HOST_CSV = `宿主机IP,RACK,总卡数,已用卡数,卡类型,状态
11.87.16.38,401-A-02,8,2,H800,Ready
11.87.16.143,501-B-02,8,1,H800,Ready
11.87.17.135,401-A-02,8,0,H800,Ready`;

export const SAMPLE_POD_CSV = `宿主机IP,应用名称,部门,GPU,状态
11.87.16.38,predictor-gpu-service,广告-某业务,2,Running
11.87.16.38,recsys-embed,京东集团-搜推,2,Running
11.87.16.143,train-job,京东集团-搜推,1,Running
11.87.17.135,,京东集团-搜推,0,Running`;
