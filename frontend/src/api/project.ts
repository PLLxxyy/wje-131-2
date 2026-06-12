import { apiPaths } from '../constants/apiPaths';
import { DashboardSummary, Project, ProjectMember, ProjectStatus } from '../types';
import { deleteData, getData, patchData, postData } from '../utils/request';

export const projectApi = {
  list: () => getData<Project[]>(apiPaths.projects),
  detail: (id: number) => getData<Project>(`${apiPaths.projects}/${id}`),
  dashboard: () => getData<DashboardSummary>(apiPaths.dashboard),
  create: (payload: Partial<Project>) => postData<Project>(apiPaths.projects, payload),
  updateProgress: (id: number, progress: number, status?: ProjectStatus) =>
    patchData<Project>(`${apiPaths.projects}/${id}/progress`, { progress, status }),
  archive: (id: number) => patchData<Project>(`${apiPaths.projects}/${id}/archive`),
  listMembers: (id: number) => getData<ProjectMember[]>(`${apiPaths.projects}/${id}/members`),
  addMember: (id: number, userId: number) =>
    postData<ProjectMember>(`${apiPaths.projects}/${id}/members`, { userId }),
  removeMember: (id: number, userId: number) =>
    deleteData<{ success: boolean }>(`${apiPaths.projects}/${id}/members/${userId}`)
};
