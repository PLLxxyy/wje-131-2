import { apiPaths } from '../constants/apiPaths';
import { User } from '../types';
import { getData } from '../utils/request';

export const userApi = {
  list: () => getData<User[]>(apiPaths.users)
};
