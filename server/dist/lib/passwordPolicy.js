"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PASSWORD_POLICY_MESSAGE = exports.isValidPassword = void 0;
const isValidPassword = (password) => typeof password === 'string'
    && password.length >= 4
    && password.length <= 15
    && !/[^A-Za-z0-9]/.test(password);
exports.isValidPassword = isValidPassword;
exports.PASSWORD_POLICY_MESSAGE = 'يجب أن تتكون كلمة المرور من 4 إلى 15 خانة، أحرف إنجليزية وأرقام فقط';
