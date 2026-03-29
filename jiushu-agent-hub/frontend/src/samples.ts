export const SAMPLE_HOST_CSV = `宿主机IP,node,RACK,label,总卡数,已用卡数,Model,状态
11.87.16.38,6.165.174.164,401-A-02,pool-serving,8,2,H800,Ready
11.87.16.143,6.165.174.162,501-B-02,pool-train,8,1,H800,Ready
11.87.17.135,6.165.149.239,401-A-02,serving,8,0,H800,Ready`;

export const SAMPLE_POD_CSV = `宿主机IP,容器IP,应用名称,部门,GPU,状态,机房,zone
11.87.16.38,172.20.1.10,predictor-gpu-ads,广告业务,2,Running,廊坊A,zone-a
11.87.16.38,172.20.1.11,recsys-embed,京东集团-搜推,2,Running,廊坊A,zone-a
11.87.16.143,172.20.2.5,train-job,京东集团-搜推,1,Running,宿迁B,zone-b
11.87.17.135,172.20.3.1,idle-placeholder,京东集团-搜推,0,Running,廊坊A,zone-a`;
