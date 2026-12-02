import { Body, Controller, Get, Header, Inject, Patch, Post } from '@nestjs/common';
import type { VerifiedIdentity } from '@casepilot/auth';
import { CurrentIdentity } from '@casepilot/auth/nestjs';
import { nullableString, numberValue, optionalString, readBody } from '@casepilot/validation/nestjs';
import { ProvisionCurrentUserHandler } from '../../application/auth/provision-current-user/provision-current-user.handler.js';
import { ProvisionCurrentUserRequest } from '../../application/auth/provision-current-user/provision-current-user.request.js';
import { GetCurrentUserProfileHandler } from '../../application/auth/get-current-user-profile/get-current-user-profile.handler.js';
import { GetCurrentUserProfileRequest } from '../../application/auth/get-current-user-profile/get-current-user-profile.request.js';
import { UpdateCurrentUserProfileHandler } from '../../application/auth/update-current-user-profile/update-current-user-profile.handler.js';
import { UpdateCurrentUserProfileRequest } from '../../application/auth/update-current-user-profile/update-current-user-profile.request.js';
import {
  ProvisionProfileHttpResponse,
  ProfileEnvelopeHttpResponse,
  toCurrentUserProfileHttpResponse,
} from './auth-http.response.js';

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(ProvisionCurrentUserHandler) private readonly provisionHandler: ProvisionCurrentUserHandler,
    @Inject(GetCurrentUserProfileHandler) private readonly getProfileHandler: GetCurrentUserProfileHandler,
    @Inject(UpdateCurrentUserProfileHandler) private readonly updateProfileHandler: UpdateCurrentUserProfileHandler,
  ) {}

  @Post('me/provision')
  @Header('Cache-Control', 'no-store')
  async provision(@CurrentIdentity() actor: VerifiedIdentity): Promise<ProvisionProfileHttpResponse> {
    const response = await this.provisionHandler.execute(new ProvisionCurrentUserRequest(actor));
    return new ProvisionProfileHttpResponse(toCurrentUserProfileHttpResponse(response.profile), response.provisioned);
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  async getMe(@CurrentIdentity() actor: VerifiedIdentity): Promise<ProfileEnvelopeHttpResponse> {
    const response = await this.getProfileHandler.execute(new GetCurrentUserProfileRequest(actor));
    return new ProfileEnvelopeHttpResponse(toCurrentUserProfileHttpResponse(response.profile));
  }

  @Patch('me')
  @Header('Cache-Control', 'no-store')
  async updateMe(
    @CurrentIdentity() actor: VerifiedIdentity,
    @Body() input: unknown,
  ): Promise<ProfileEnvelopeHttpResponse> {
    const body = readBody(input, ['version', 'firstName', 'lastName', 'displayName', 'locale', 'timezone']);
    const response = await this.updateProfileHandler.execute(new UpdateCurrentUserProfileRequest(
      actor,
      numberValue(body, 'version'),
      {
        firstName: optionalString(body, 'firstName'),
        lastName: optionalString(body, 'lastName'),
        displayName: nullableString(body, 'displayName'),
        locale: nullableString(body, 'locale'),
        timezone: nullableString(body, 'timezone'),
      },
    ));
    return new ProfileEnvelopeHttpResponse(toCurrentUserProfileHttpResponse(response.profile));
  }
}
